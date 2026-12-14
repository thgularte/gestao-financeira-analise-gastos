/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { Client } from 'pg';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';
import { setupOpenApi } from '../src/openapi';

jest.setTimeout(30000);

describe('SPEC-03 idempotency integration', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let tokenA: string;
  let tokenB: string;
  let userA: string;
  let userB: string;
  let accountA: string;
  let accountB: string;
  let categoryA: string;
  let categoryB: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const key = '6f1f79a5-66eb-42ca-985b-12b02e9359fc';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function startApp() {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    setupOpenApi(app);
    await app.init();
    db = app.get(DatabaseService);
  }

  async function createUser(email: string) {
    const signup = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email, password })
      .expect(201);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return {
      id: signup.body.user.id as string,
      token: login.body.accessToken as string,
    };
  }

  async function createFinancialFixtures(token: string, label: string) {
    const account = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(token))
      .send({
        name: `Idempotency ${label}`,
        accountType: 'CHECKING',
        initialBalanceCents: 0,
        initialBalanceDate: new Date().toISOString().slice(0, 10),
      })
      .expect(201);
    const category = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set(auth(token))
      .send({ name: `Idempotency ${label}` })
      .expect(201);
    return {
      accountId: account.body.id as string,
      categoryId: category.body.id as string,
    };
  }

  const expense = (
    accountId: string,
    categoryId: string,
    description = 'Idempotency expense',
  ) => ({
    transactionDate: new Date().toISOString().slice(0, 10),
    description,
    amountCents: 12345,
    categoryId,
    isEssential: true,
    paymentMethod: 'PIX',
    sourceAccountId: accountId,
    notes: null,
    budgetPeriodId: null,
    reserveUse: null,
  });

  beforeAll(async () => {
    if (process.env.DATABASE_NAME !== 'db_finance_app_teste')
      throw new Error('Requires db_finance_app_teste');
    process.env.DATABASE_POOL_MAX = '4';
    await startApp();
    const identity = await db.query<{ db: string; addr: string }>(
      'SELECT current_database() db, inet_server_addr()::text addr',
    );
    expect(identity.rows[0].db).toBe('db_finance_app_teste');
    expect(['::1/128', '127.0.0.1/32']).toContain(identity.rows[0].addr);

    const a = await createUser(`idem-a-${suffix}@example.test`);
    const b = await createUser(`idem-b-${suffix}@example.test`);
    userA = a.id;
    tokenA = a.token;
    userB = b.id;
    tokenB = b.token;
    const fixturesA = await createFinancialFixtures(tokenA, 'A');
    const fixturesB = await createFinancialFixtures(tokenB, 'B');
    accountA = fixturesA.accountId;
    categoryA = fixturesA.categoryId;
    accountB = fixturesB.accountId;
    categoryB = fixturesB.categoryId;
  });

  afterAll(async () => {
    if (db && userA && userB) {
      const ids = [userA, userB];
      await db.query(
        'DELETE FROM public.financial_change_log WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.api_idempotency_keys WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.transactions WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.accounts WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.categories WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.profiles WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.api_refresh_tokens WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.app_users WHERE id = ANY($1::uuid[])',
        [ids],
      );
    }
    await app?.close();
  });

  it('replays lost responses without duplicate movement or change-log rows', async () => {
    const payload = expense(accountA, categoryA);
    const first = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .set('Idempotency-Key', key)
      .send(payload)
      .expect(201);
    const replay = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .set('Idempotency-Key', key)
      .send(payload)
      .expect(201);
    expect(replay.headers['idempotency-key-replayed']).toBe('true');
    expect(replay.body).toEqual(first.body);
    const counts = await db.query<{ movements: string; logs: string }>(
      `SELECT (SELECT count(*) FROM public.transactions WHERE id=$1) movements,
              (SELECT count(*) FROM public.financial_change_log WHERE entity_id=$1 AND entity_type='EXPENSE') logs`,
      [first.body.id],
    );
    expect(counts.rows[0]).toEqual({ movements: '1', logs: '1' });
  });

  it('rejects key reuse with a changed request and isolates identical keys by user', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .set('Idempotency-Key', key)
      .send(expense(accountA, categoryA, 'Changed payload'))
      .expect(409);
    const sameKey = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenB))
      .set('Idempotency-Key', key)
      .send(expense(accountB, categoryB))
      .expect(201);
    expect(sameKey.body.userId).toBe(userB);
  });

  it('serializes concurrent requests and rolls back failed claims with the financial write', async () => {
    const concurrentKey = 'bdcb7b7b-7096-47ad-aeac-dcc5e8c6a7e3';
    const concurrentPayload = expense(
      accountA,
      categoryA,
      'Concurrent idempotent expense',
    );
    const concurrent = await Promise.all(
      [1, 2, 3].map(() =>
        request(app.getHttpServer())
          .post('/api/v1/transactions/expenses')
          .set(auth(tokenA))
          .set('Idempotency-Key', concurrentKey)
          .send(concurrentPayload),
      ),
    );
    expect(concurrent.map((response) => response.status)).toEqual([
      201, 201, 201,
    ]);
    expect(concurrent[0].body.id).toBe(concurrent[1].body.id);
    expect(concurrent[0].body.id).toBe(concurrent[2].body.id);
    const concurrentCounts = await db.query<{
      movements: string;
      logs: string;
    }>(
      `SELECT (SELECT count(*) FROM public.transactions WHERE id=$1) movements,
              (SELECT count(*) FROM public.financial_change_log WHERE entity_id=$1 AND entity_type='EXPENSE') logs`,
      [concurrent[0].body.id],
    );
    expect(concurrentCounts.rows[0]).toEqual({ movements: '1', logs: '1' });

    const rollbackKey = 'd06ee1f9-7d34-4909-9a04-d31ea26b3812';
    const invalidOwnership = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .set('Idempotency-Key', rollbackKey)
      .send(expense(accountA, categoryB, 'Must rollback'));
    expect(invalidOwnership.status).toBeGreaterThanOrEqual(400);
    const rolledBack = await db.query<{ movements: string; logs: string }>(
      `SELECT (SELECT count(*) FROM public.transactions WHERE user_id=$1 AND description='Must rollback') movements,
              (SELECT count(*) FROM public.financial_change_log WHERE user_id=$1 AND after_data->>'description'='Must rollback') logs`,
      [userA],
    );
    expect(rolledBack.rows[0]).toEqual({ movements: '0', logs: '0' });
    const retry = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .set('Idempotency-Key', rollbackKey)
      .send(expense(accountA, categoryA, 'Retry after rollback'))
      .expect(201);
    const count = await db.query<{ count: string }>(
      'SELECT count(*) FROM public.transactions WHERE id = $1',
      [retry.body.id],
    );
    expect(count.rows[0].count).toBe('1');
  });

  it('waits on the per-user PostgreSQL lock across independent sessions', async () => {
    const holder = new Client({
      host: process.env.DATABASE_HOST,
      port: Number(process.env.DATABASE_PORT),
      database: process.env.DATABASE_NAME,
      user: process.env.DATABASE_USER,
      password: process.env.DATABASE_PASSWORD,
      ssl: process.env.DATABASE_SSL === 'true',
    });
    const observer = new Client({
      host: process.env.DATABASE_HOST,
      port: Number(process.env.DATABASE_PORT),
      database: process.env.DATABASE_NAME,
      user: process.env.DATABASE_USER,
      password: process.env.DATABASE_PASSWORD,
      ssl: process.env.DATABASE_SSL === 'true',
    });
    await holder.connect();
    await observer.connect();
    try {
      const identity = await holder.query<{
        db: string;
        addr: string;
        pid: number;
      }>(
        'SELECT current_database() db, inet_server_addr()::text addr, pg_backend_pid() pid',
      );
      expect(identity.rows[0].db).toBe('db_finance_app_teste');
      expect(['::1/128', '127.0.0.1/32']).toContain(identity.rows[0].addr);
      const holderPid = identity.rows[0].pid;
      await holder.query('BEGIN');
      await holder.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 98123))',
        [userA],
      );

      const key = '928dded0-585d-4a89-83a8-1e47796859fa';
      const pendingRequest = request(app.getHttpServer())
        .post('/api/v1/transactions/expenses')
        .set(auth(tokenA))
        .set('Idempotency-Key', key)
        .send(expense(accountA, categoryA, 'Cross-session lock expense'));
      const pendingResponse = pendingRequest.then((value) => value);
      let waitingPid: number | undefined;
      for (
        let attempt = 0;
        attempt < 40 && waitingPid === undefined;
        attempt++
      ) {
        const waiting = await observer.query<{ pid: number }>(
          `SELECT pid FROM pg_stat_activity
           WHERE datname = current_database() AND pid <> $1
             AND wait_event_type = 'Lock'
             AND query LIKE '%pg_advisory_xact_lock%'
           LIMIT 1`,
          [holderPid],
        );
        waitingPid = waiting.rows[0]?.pid;
        if (waitingPid === undefined)
          await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(waitingPid).toBeDefined();
      expect(waitingPid).not.toBe(holderPid);
      await holder.query('COMMIT');
      const result = await pendingResponse;
      expect(result.status).toBe(201);
      expect(result.body.description).toBe('Cross-session lock expense');
    } finally {
      await holder.query('ROLLBACK').catch(() => undefined);
      await holder.end();
      await observer.end();
    }
  });

  it('exposes authenticated result recovery without crossing user boundaries', async () => {
    const completed = await request(app.getHttpServer())
      .get(`/api/v1/idempotency/${key}`)
      .set(auth(tokenA))
      .expect(200);
    expect(completed.body.state).toBe('COMPLETED');
    const isolated = await request(app.getHttpServer())
      .get(`/api/v1/idempotency/${key}`)
      .set(auth(tokenB))
      .expect(200);
    expect(isolated.body.state).toBe('COMPLETED');
    expect(isolated.body.body.userId).toBe(userB);
    const keyHash = createHash('sha256').update(key).digest('hex');
    await db.query(
      `UPDATE public.api_idempotency_keys
       SET completed_at = statement_timestamp() - interval '25 hours',
           expires_at = statement_timestamp() - interval '1 hour'
       WHERE user_id = $1 AND key_hash = $2`,
      [userA, keyHash],
    );
    const expired = await request(app.getHttpServer())
      .get(`/api/v1/idempotency/${key}`)
      .set(auth(tokenA))
      .expect(200);
    expect(expired.body).toEqual({ state: 'EXPIRED' });
    const tombstone = await db.query<{
      response_body: string | null;
      response_has_body: boolean;
    }>(
      'SELECT response_body, response_has_body FROM public.api_idempotency_keys WHERE user_id = $1 AND key_hash = $2',
      [userA, keyHash],
    );
    expect(tombstone.rows[0]).toEqual({
      response_body: null,
      response_has_body: false,
    });
  });

  it('replays a committed response after the NestJS process restarts', async () => {
    const restartKey = 'e3082a45-1134-4488-9935-62836fa083ab';
    const payload = expense(accountA, categoryA, 'Restart recovery expense');
    const first = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .set('Idempotency-Key', restartKey)
      .send(payload)
      .expect(201);
    await app.close();
    await startApp();
    const recovered = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .set('Idempotency-Key', restartKey)
      .send(payload)
      .expect(201);
    expect(recovered.headers['idempotency-key-replayed']).toBe('true');
    expect(recovered.body).toEqual(first.body);
    const counts = await db.query<{ movements: string; logs: string }>(
      `SELECT (SELECT count(*) FROM public.transactions WHERE id=$1) movements,
              (SELECT count(*) FROM public.financial_change_log WHERE entity_id=$1 AND entity_type='EXPENSE') logs`,
      [first.body.id],
    );
    expect(counts.rows[0]).toEqual({ movements: '1', logs: '1' });
  });

  it('documents the optional gradual-rollout header in OpenAPI', async () => {
    const openApi = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    expect(
      openApi.body.paths['/api/v1/transactions/expenses'].post.parameters,
    ).toContainEqual(
      expect.objectContaining({
        name: 'Idempotency-Key',
        in: 'header',
        required: false,
        schema: { type: 'string', format: 'uuid' },
      }),
    );
    const paths = openApi.body.paths as Record<string, unknown>;
    for (const [path, pathItem] of Object.entries(paths)) {
      if (path.startsWith('/api/v1/auth/')) continue;
      if (!pathItem || typeof pathItem !== 'object') continue;
      for (const method of ['post', 'put', 'patch', 'delete']) {
        const operation = (pathItem as Record<string, unknown>)[method];
        if (!operation || typeof operation !== 'object') continue;
        const parameters = (operation as { parameters?: unknown }).parameters;
        expect(parameters).toContainEqual(
          expect.objectContaining({
            name: 'Idempotency-Key',
            in: 'header',
            required: false,
          }),
        );
      }
    }
  });
});

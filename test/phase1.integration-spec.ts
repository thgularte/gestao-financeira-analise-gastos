/* eslint-disable
  @typescript-eslint/no-unsafe-assignment,
  @typescript-eslint/no-unsafe-member-access,
  @typescript-eslint/no-unsafe-call,
  @typescript-eslint/no-unsafe-return,
  @typescript-eslint/no-unsafe-argument
*/
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';
import { setupOpenApi } from '../src/openapi';
import request from 'supertest';
import { Pool } from 'pg';

jest.setTimeout(30000);

describe('Finance API phase 1 (PostgreSQL integration)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let tokenA: string;
  let tokenB: string;
  let refreshA: string;
  let userA: { id: string; email: string };
  let userB: { id: string; email: string };
  let accountA: string;
  let accountB: string;
  let categoryA: string;
  let sourceA: string;

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const emailA = `phase1-a-${suffix}@example.test`;
  const emailB = `phase1-b-${suffix}@example.test`;
  const password = 'Integration-Password-123';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const testingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = testingModule.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    setupOpenApi(app);
    await app.init();
    database = app.get(DatabaseService);
    await database.query('SELECT 1');
    const databaseIdentity = await database.query<{
      database: string;
      server_address: string | null;
    }>(
      'SELECT current_database() AS database, inet_server_addr()::text AS server_address',
    );
    if (
      databaseIdentity.rows[0].database !== 'db_finance_app_teste' ||
      !['127.0.0.1/32', '::1/128'].includes(
        databaseIdentity.rows[0].server_address ?? '',
      )
    ) {
      throw new Error(
        'Integration test connection is not the local test database.',
      );
    }

    const signupA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: emailA, password })
      .expect(201);
    userA = signupA.body.user;
    const signupB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: emailB, password })
      .expect(201);
    userB = signupB.body.user;
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: emailA, password })
      .expect(200);
    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: emailB, password })
      .expect(200);
    tokenA = loginA.body.accessToken;
    tokenB = loginB.body.accessToken;
    refreshA = loginA.body.refreshToken;
  });

  afterAll(async () => {
    if (database) {
      await database.query(
        'DROP TRIGGER IF EXISTS phase1_fail_account_delete_after_log ON public.accounts',
      );
      await database.query(
        'DROP FUNCTION IF EXISTS public.phase1_fail_account_delete_after_log()',
      );
    }
    const ids = [userA?.id, userB?.id].filter(
      (id): id is string => typeof id === 'string',
    );
    if (database && ids.length > 0) {
      await database.query(
        'DELETE FROM public.transactions WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.profiles WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.financial_change_log WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.categories WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.income_sources WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.accounts WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.app_users WHERE id = ANY($1::uuid[])',
        [ids],
      );
    }
    await app?.close();
  });

  it('serves liveness/readiness and the OpenAPI document', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect({ status: 'ok' });
    await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    const openApi = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    expect(openApi.body.paths['/api/v1/accounts']).toBeDefined();
    expect(openApi.body.paths['/api/v1/auth/sign-in']).toBeDefined();
  });

  it('authenticates bcrypt passwords, rejects bad credentials and validates JWT expiry', async () => {
    expect(userA.id).toMatch(/^[0-9a-f-]{36}$/i);
    await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: emailA, password: 'Wrong-Password-123' })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: `missing-${suffix}@example.test`, password })
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(auth('not-a-jwt'))
      .expect(401);
    const jwt = app.get(JwtService);
    const expired = await jwt.signAsync(
      { sub: userA.id, email: emailA },
      { expiresIn: -1 },
    );
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(auth(expired))
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(auth(tokenA))
      .expect(200)
      .expect({ id: userA.id, email: emailA });
  });

  it('rotates refresh tokens and revokes them on sign-out', async () => {
    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshA })
      .expect(200);
    expect(rotated.body.refreshToken).not.toBe(refreshA);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshA })
      .expect(401);

    const newSession = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: emailA, password })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/auth/sign-out')
      .set(auth(newSession.body.accessToken))
      .send({ refreshToken: newSession.body.refreshToken })
      .expect(204);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: newSession.body.refreshToken })
      .expect(401);
  });

  it('creates an idempotent profile with the Finance App response shape', async () => {
    const missing = await request(app.getHttpServer())
      .get('/api/v1/me/profile')
      .set(auth(tokenA))
      .expect(200);
    expect(missing.body).toBeNull();
    const created = await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenA))
      .send({ name: 'Pessoa de teste' })
      .expect(201);
    expect(created.body).toMatchObject({
      userId: userA.id,
      name: 'Pessoa de teste',
      currencyCode: 'BRL',
      timezone: 'America/Sao_Paulo',
    });
    const again = await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenA))
      .send({ name: 'Nome ignorado' })
      .expect(201);
    expect(again.body.id).toBe(created.body.id);
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenA))
      .send({ userId: userB.id, name: 'Intrusão' })
      .expect(400);
  });

  it('isolates accounts on reads, updates and deletes and maps safe cents', async () => {
    const responseA = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(tokenA))
      .send({
        name: 'Conta A',
        institutionName: 'Banco',
        accountType: 'CHECKING',
        initialBalanceCents: 0,
        initialBalanceDate: '2026-11-01',
      })
      .expect(201);
    accountA = responseA.body.id;
    const responseB = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(tokenB))
      .send({
        name: 'Conta B',
        accountType: 'CASH',
        initialBalanceCents: 0,
        initialBalanceDate: '2026-11-01',
      })
      .expect(201);
    accountB = responseB.body.id;
    expect(responseA.body).toMatchObject({
      initialBalanceCents: 0,
      accountType: 'CHECKING',
    });
    const balanceAccount = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(tokenA))
      .send({
        name: 'Conta com saldo inicial',
        accountType: 'DIGITAL',
        initialBalanceCents: 1250,
        initialBalanceDate: '2026-11-01',
      })
      .expect(201);
    expect(balanceAccount.body.initialBalanceCents).toBe(1250);
    await request(app.getHttpServer())
      .get('/api/v1/accounts')
      .set(auth(tokenA))
      .expect(200)
      .expect((res) =>
        expect(res.body.map((row: { id: string }) => row.id)).toContain(
          accountA,
        ),
      );
    await request(app.getHttpServer())
      .get('/api/v1/accounts?active=true')
      .set(auth(tokenA))
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/accounts/balance-transactions')
      .set(auth(tokenA))
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/accounts/${accountB}`)
      .set(auth(tokenA))
      .send({ name: 'Tentativa' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/accounts/${accountB}`)
      .set(auth(tokenA))
      .expect(404);
    const disposable = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(tokenA))
      .send({
        name: 'Conta descartável',
        accountType: 'DIGITAL',
        initialBalanceCents: 0,
        initialBalanceDate: '2026-11-01',
      })
      .expect(201);
    await request(app.getHttpServer())
      .delete(`/api/v1/accounts/${disposable.body.id}`)
      .set(auth(tokenA))
      .expect(204);
    const deletionLogs = await database.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.financial_change_log
       WHERE user_id = $1 AND entity_type = 'ACCOUNT' AND entity_id = $2 AND action = 'DELETE'`,
      [userA.id, disposable.body.id],
    );
    expect(deletionLogs.rows[0].count).toBe('1');
    const blockedLogs = await database.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.financial_change_log
       WHERE user_id = $1 AND entity_type = 'ACCOUNT' AND entity_id = $2 AND action = 'DELETE'`,
      [userA.id, balanceAccount.body.id],
    );
    expect(blockedLogs.rows[0].count).toBe('0');
  });

  it('rolls back the account deletion and its audit when the physical delete fails', async () => {
    await database.query(`
      CREATE OR REPLACE FUNCTION public.phase1_fail_account_delete_after_log()
      RETURNS trigger LANGUAGE plpgsql AS $body$
      BEGIN
        IF OLD.name = 'rollback-delete-fixture' THEN
          RAISE EXCEPTION 'forced account delete failure';
        END IF;
        RETURN OLD;
      END;
      $body$;
      DROP TRIGGER IF EXISTS phase1_fail_account_delete_after_log ON public.accounts;
      CREATE TRIGGER phase1_fail_account_delete_after_log
      BEFORE DELETE ON public.accounts FOR EACH ROW
      EXECUTE FUNCTION public.phase1_fail_account_delete_after_log();
    `);
    try {
      const fixture = await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'rollback-delete-fixture',
          accountType: 'DIGITAL',
          initialBalanceCents: 0,
          initialBalanceDate: '2026-11-01',
        })
        .expect(201);
      await request(app.getHttpServer())
        .delete(`/api/v1/accounts/${fixture.body.id}`)
        .set(auth(tokenA))
        .expect(409);
      const state = await database.query<{
        account_count: string;
        delete_count: string;
      }>(
        `SELECT
           (SELECT count(*)::text FROM public.accounts WHERE id = $2 AND user_id = $1) AS account_count,
           (SELECT count(*)::text FROM public.financial_change_log WHERE user_id = $1 AND entity_id = $2 AND action = 'DELETE') AS delete_count`,
        [userA.id, fixture.body.id],
      );
      expect(state.rows[0]).toEqual({ account_count: '1', delete_count: '0' });
    } finally {
      await database.query(
        'DROP TRIGGER IF EXISTS phase1_fail_account_delete_after_log ON public.accounts',
      );
      await database.query(
        'DROP FUNCTION IF EXISTS public.phase1_fail_account_delete_after_log()',
      );
    }
  });

  it('serializes concurrent account deletes across independent PostgreSQL sessions', async () => {
    const fixture = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(tokenA))
      .send({
        name: 'concurrent-delete-fixture',
        accountType: 'DIGITAL',
        initialBalanceCents: 0,
        initialBalanceDate: '2026-11-01',
      })
      .expect(201);
    const pool = new Pool({
      host: process.env.DATABASE_HOST,
      port: Number(process.env.DATABASE_PORT || 5432),
      database: process.env.DATABASE_NAME,
      user: process.env.DATABASE_USER,
      password: process.env.DATABASE_PASSWORD || '',
      ssl: process.env.DATABASE_SSL === 'true',
      max: 2,
    });
    const first = await pool.connect();
    const second = await pool.connect();
    let firstTransactionOpen = false;
    let secondTransactionOpen = false;
    let duplicateAttempt: Promise<unknown> | undefined;
    try {
      expect(first).not.toBe(second);
      await first.query('BEGIN');
      firstTransactionOpen = true;
      await first.query("SELECT set_config('app.user_id', $1, true)", [
        userA.id,
      ]);
      await first.query('SELECT public.delete_account_if_unused($1)', [
        fixture.body.id,
      ]);

      await second.query('BEGIN');
      secondTransactionOpen = true;
      await second.query("SELECT set_config('app.user_id', $1, true)", [
        userA.id,
      ]);
      const secondPid = await second.query<{ pid: number }>(
        'SELECT pg_backend_pid() AS pid',
      );
      const firstPid = await first.query<{ pid: number }>(
        'SELECT pg_backend_pid() AS pid',
      );
      expect(secondPid.rows[0].pid).not.toBe(firstPid.rows[0].pid);
      let secondFinished = false;
      duplicateAttempt = second
        .query('SELECT public.delete_account_if_unused($1)', [fixture.body.id])
        .finally(() => {
          secondFinished = true;
        });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(secondFinished).toBe(false);
      await first.query('COMMIT');
      firstTransactionOpen = false;
      await expect(duplicateAttempt).rejects.toMatchObject({ code: 'P0001' });
      await second.query('ROLLBACK');
      secondTransactionOpen = false;

      const deletionLogs = await database.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public.financial_change_log
         WHERE user_id = $1 AND entity_type = 'ACCOUNT' AND entity_id = $2 AND action = 'DELETE'`,
        [userA.id, fixture.body.id],
      );
      expect(deletionLogs.rows[0].count).toBe('1');
    } finally {
      if (firstTransactionOpen) await first.query('ROLLBACK');
      if (duplicateAttempt) await duplicateAttempt.catch(() => undefined);
      if (secondTransactionOpen) await second.query('ROLLBACK');
      first.release();
      second.release();
      await pool.end();
    }
  });

  it('isolates categories, supports lifecycle, and blocks deletion while referenced', async () => {
    const own = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set(auth(tokenA))
      .send({ name: 'Categoria A', description: 'Fixture' })
      .expect(201);
    categoryA = own.body.id;
    const foreign = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set(auth(tokenB))
      .send({ name: 'Categoria B' })
      .expect(201);
    await request(app.getHttpServer())
      .get('/api/v1/categories?active=true')
      .set(auth(tokenA))
      .expect(200)
      .expect((res) =>
        expect(
          res.body.some((row: { id: string }) => row.id === foreign.body.id),
        ).toBe(false),
      );
    await request(app.getHttpServer())
      .patch(`/api/v1/categories/${foreign.body.id}`)
      .set(auth(tokenA))
      .send({ name: 'Hijack' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/categories/${foreign.body.id}`)
      .set(auth(tokenA))
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/categories/${categoryA}`)
      .set(auth(tokenA))
      .send({ name: 'Categoria renomeada' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/categories/${categoryA}/archive`)
      .set(auth(tokenA))
      .expect(204);
    await request(app.getHttpServer())
      .post(`/api/v1/categories/${categoryA}/reactivate`)
      .set(auth(tokenA))
      .expect(204);
    const disposable = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set(auth(tokenA))
      .send({ name: 'Categoria descartável' })
      .expect(201);
    await request(app.getHttpServer())
      .delete(`/api/v1/categories/${disposable.body.id}`)
      .set(auth(tokenA))
      .expect(204);
  });

  it('isolates income sources, supports lifecycle and blocks deletion while referenced', async () => {
    const own = await request(app.getHttpServer())
      .post('/api/v1/income-sources')
      .set(auth(tokenA))
      .send({ name: 'Fonte A' })
      .expect(201);
    sourceA = own.body.id;
    const foreign = await request(app.getHttpServer())
      .post('/api/v1/income-sources')
      .set(auth(tokenB))
      .send({ name: 'Fonte B' })
      .expect(201);
    await request(app.getHttpServer())
      .get('/api/v1/income-sources?active=true')
      .set(auth(tokenA))
      .expect(200)
      .expect((res) =>
        expect(
          res.body.some((row: { id: string }) => row.id === foreign.body.id),
        ).toBe(false),
      );
    await request(app.getHttpServer())
      .patch(`/api/v1/income-sources/${foreign.body.id}`)
      .set(auth(tokenA))
      .send({ name: 'Hijack' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/income-sources/${foreign.body.id}`)
      .set(auth(tokenA))
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/income-sources/${sourceA}`)
      .set(auth(tokenA))
      .send({ name: 'Fonte renomeada' })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/income-sources/${sourceA}/archive`)
      .set(auth(tokenA))
      .expect(204);
    await request(app.getHttpServer())
      .post(`/api/v1/income-sources/${sourceA}/reactivate`)
      .set(auth(tokenA))
      .expect(204);
    const disposable = await request(app.getHttpServer())
      .post('/api/v1/income-sources')
      .set(auth(tokenA))
      .send({ name: 'Fonte descartável' })
      .expect(201);
    await request(app.getHttpServer())
      .delete(`/api/v1/income-sources/${disposable.body.id}`)
      .set(auth(tokenA))
      .expect(204);

    await database.query(
      `INSERT INTO public.transactions
       (user_id,transaction_type,transaction_date,description,amount_cents,destination_account_id,income_source_id)
       VALUES ($1,'INCOME',CURRENT_DATE,'Integration income',1,$2,$3)`,
      [userA.id, accountA, sourceA],
    );
    await request(app.getHttpServer())
      .delete(`/api/v1/income-sources/${sourceA}`)
      .set(auth(tokenA))
      .expect(409);
  });

  it('blocks deleting categories/accounts in use and returns only the owner’s balance transactions', async () => {
    await database.query(
      `INSERT INTO public.transactions
       (user_id,transaction_type,transaction_date,description,amount_cents,category_id,is_essential,payment_method,source_account_id)
       VALUES ($1,'EXPENSE',CURRENT_DATE,'Integration expense',1,$2,true,'PIX',$3)`,
      [userA.id, categoryA, accountA],
    );
    await request(app.getHttpServer())
      .delete(`/api/v1/categories/${categoryA}`)
      .set(auth(tokenA))
      .expect(409);
    await request(app.getHttpServer())
      .delete(`/api/v1/accounts/${accountA}`)
      .set(auth(tokenA))
      .expect(409);
    await request(app.getHttpServer())
      .delete(`/api/v1/accounts/${accountA}`)
      .set(auth(tokenA))
      .expect(409);
    const rows = await request(app.getHttpServer())
      .get('/api/v1/accounts/balance-transactions')
      .set(auth(tokenA))
      .expect(200);
    expect(rows.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ transactionType: 'INCOME', amountCents: 1 }),
        expect.objectContaining({ transactionType: 'EXPENSE', amountCents: 1 }),
      ]),
    );
  });

  it('clears set_config at commit before the next pooled query', async () => {
    const scoped = await database.withUserTransaction(
      userA.id,
      async (client) => {
        const result = await client.query(
          "SELECT current_setting('app.user_id', true) AS current_user_id",
        );
        return result.rows[0].current_user_id;
      },
    );
    expect(scoped).toBe(userA.id);
    const outside = await database.query(
      "SELECT current_setting('app.user_id', true) AS current_user_id",
    );
    expect([null, '']).toContain(outside.rows[0].current_user_id);
    const nextUser = await database.withUserTransaction(
      userB.id,
      async (client) => {
        const result = await client.query(
          "SELECT current_setting('app.user_id', true) AS current_user_id",
        );
        return result.rows[0].current_user_id;
      },
    );
    expect(nextUser).toBe(userB.id);
  });
});

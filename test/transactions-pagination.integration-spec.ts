/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';

jest.setTimeout(30000);

describe('Transactions pagination rollout', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let userAId: string;
  let userBId: string;
  let tokenA: string;
  let tokenB: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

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

  async function createExpense(
    token: string,
    description: string,
    date: string,
  ) {
    const account = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(token))
      .send({
        name: `Paginação ${description}`,
        accountType: 'CHECKING',
        initialBalanceCents: 0,
        initialBalanceDate: '2026-01-01',
      })
      .expect(201);
    const category = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set(auth(token))
      .send({ name: `Categoria ${description}` })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(token))
      .send({
        transactionDate: date,
        description,
        amountCents: 1250,
        categoryId: category.body.id,
        isEssential: true,
        paymentMethod: 'PIX',
        sourceAccountId: account.body.id,
        notes: null,
      })
      .expect(201);
  }

  beforeAll(async () => {
    if (process.env.DATABASE_NAME !== 'db_finance_app_teste') {
      throw new Error('Requires DATABASE_NAME=db_finance_app_teste');
    }
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
    database = app.get(DatabaseService);
    const identity = await database.query<{
      database: string;
      address: string;
      port: number;
    }>(
      'SELECT current_database() AS database, inet_server_addr()::text AS address, inet_server_port() AS port',
    );
    expect(identity.rows[0]).toEqual({
      database: 'db_finance_app_teste',
      address: expect.stringMatching(/^(::1\/128|127\.0\.0\.1\/32)$/),
      port: 5432,
    });

    const userA = await createUser(
      `transactions-page-a-${suffix}@example.test`,
    );
    const userB = await createUser(
      `transactions-page-b-${suffix}@example.test`,
    );
    userAId = userA.id;
    userBId = userB.id;
    tokenA = userA.token;
    tokenB = userB.token;
    await createExpense(tokenA, 'Lançamento A 1', '2026-12-10');
    await createExpense(tokenA, 'Lançamento A 2', '2026-12-11');
    await createExpense(tokenA, 'Lançamento A 3', '2026-12-12');
    await createExpense(tokenB, 'Lançamento B', '2026-12-12');
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (database && ids.length) {
      await database.query(
        'DELETE FROM public.financial_change_log WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.transactions WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.categories WHERE user_id = ANY($1::uuid[])',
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

  it('preserves the legacy array route and returns stable bounded pages', async () => {
    const legacy = await request(app.getHttpServer())
      .get('/api/v1/transactions/all')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(3);

    const first = await request(app.getHttpServer())
      .get('/api/v1/transactions/all/page?page=0&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    const second = await request(app.getHttpServer())
      .get('/api/v1/transactions/all/page?page=1&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries).toHaveLength(2);
    expect(second.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(second.body.entries).toHaveLength(1);
    expect(first.body.entries[0].id).not.toBe(second.body.entries[0].id);
  });

  it('isolates pages by user and rejects invalid bounds', async () => {
    const otherUser = await request(app.getHttpServer())
      .get('/api/v1/transactions/all/page?page=0&pageSize=100')
      .set(auth(tokenB))
      .expect(200);
    expect(otherUser.body.total).toBe(1);
    expect(otherUser.body.entries).toHaveLength(1);
    await request(app.getHttpServer())
      .get('/api/v1/transactions/all/page?page=-1&pageSize=10')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/transactions/all/page?page=0&pageSize=101')
      .set(auth(tokenA))
      .expect(400);
  });

  it('keeps history pages complete and deterministic when dates and creation times tie', async () => {
    const account = await database.query<{ id: string }>(
      'SELECT id FROM public.accounts WHERE user_id=$1 LIMIT 1',
      [userAId],
    );
    const category = await database.query<{ id: string }>(
      'SELECT id FROM public.categories WHERE user_id=$1 LIMIT 1',
      [userAId],
    );
    const inserted = await database.query<{ id: string }>(
      `INSERT INTO public.transactions
       (user_id,transaction_type,transaction_date,description,amount_cents,source_account_id,category_id,is_essential,payment_method,created_at)
       SELECT $1,'EXPENSE','2027-01-31'::date,'Empate '||n,100,$2,$3,true,'PIX','2027-01-31T12:00:00Z'::timestamptz
       FROM generate_series(1,26) n RETURNING id`,
      [userAId, account.rows[0].id, category.rows[0].id],
    );
    const ids: string[] = [];
    for (const page of [0, 1]) {
      const result = await request(app.getHttpServer())
        .get(
          `/api/v1/transactions/history?month=2027-01-01&page=${page}&pageSize=25`,
        )
        .set(auth(tokenA))
        .expect(200);
      expect(result.body.total).toBe(26);
      expect(result.body.entries).toHaveLength(page === 0 ? 25 : 1);
      const entries: { transaction: { id: string } }[] = result.body.entries;
      ids.push(...entries.map((entry) => entry.transaction.id));
    }
    expect(new Set(ids).size).toBe(26);
    expect(ids).toEqual(
      inserted.rows
        .map((row) => row.id)
        .sort()
        .reverse(),
    );
    const other = await request(app.getHttpServer())
      .get('/api/v1/transactions/history?month=2027-01-01&page=0&pageSize=25')
      .set(auth(tokenB))
      .expect(200);
    expect(other.body.total).toBe(0);
  });
});

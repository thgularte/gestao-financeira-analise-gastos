/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';

jest.setTimeout(30000);

describe('Account balance transactions pagination rollout', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let userAId: string;
  let userBId: string;
  let tokenA: string;
  let tokenB: string;
  let accountsA: string[] = [];
  let accountsB: string[] = [];
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const emails = [
    `balance-page-a-${suffix}@example.test`,
    `balance-page-b-${suffix}@example.test`,
  ];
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

  async function createAccount(token: string, name: string) {
    const result = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(token))
      .send({
        name,
        accountType: 'CHECKING',
        initialBalanceCents: 100000,
        initialBalanceDate: '2026-01-01',
      })
      .expect(201);
    return result.body.id as string;
  }

  async function transfer(
    token: string,
    sourceAccountId: string,
    destinationAccountId: string,
    transactionDate: string,
  ) {
    await request(app.getHttpServer())
      .post('/api/v1/transactions/transfers')
      .set(auth(token))
      .send({
        transactionDate,
        description: `Transferência ${transactionDate}`,
        amountCents: 1000,
        sourceAccountId,
        destinationAccountId,
      })
      .expect(201);
  }

  beforeAll(async () => {
    if (process.env.DATABASE_NAME !== 'db_finance_app_teste')
      throw new Error('Requires DATABASE_NAME=db_finance_app_teste');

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

    const userA = await createUser(emails[0]);
    const userB = await createUser(emails[1]);
    userAId = userA.id;
    userBId = userB.id;
    tokenA = userA.token;
    tokenB = userB.token;
    accountsA = [
      await createAccount(tokenA, 'Origem saldo A'),
      await createAccount(tokenA, 'Destino saldo A'),
    ];
    accountsB = [
      await createAccount(tokenB, 'Origem saldo B'),
      await createAccount(tokenB, 'Destino saldo B'),
    ];
    await transfer(tokenA, accountsA[0], accountsA[1], '2026-08-01');
    await transfer(tokenA, accountsA[0], accountsA[1], '2026-09-01');
    await transfer(tokenA, accountsA[0], accountsA[1], '2026-10-01');
    await transfer(tokenB, accountsB[0], accountsB[1], '2026-12-01');
  });

  afterAll(async () => {
    const userIds = [userAId, userBId].filter(Boolean);
    if (database && userIds.length) {
      await database.query(
        'DELETE FROM public.financial_change_log WHERE user_id=ANY($1::uuid[])',
        [userIds],
      );
      await database.query(
        'DELETE FROM public.transactions WHERE user_id=ANY($1::uuid[])',
        [userIds],
      );
      await database.query(
        'DELETE FROM public.accounts WHERE user_id=ANY($1::uuid[])',
        [userIds],
      );
      await database.query(
        'DELETE FROM public.app_users WHERE id=ANY($1::uuid[])',
        [userIds],
      );
    }
    await app?.close();
  });

  it('keeps the balance array intact while pages remain ordered and isolated by user', async () => {
    const legacy = await request(app.getHttpServer())
      .get('/api/v1/accounts/balance-transactions')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(3);

    const first = await request(app.getHttpServer())
      .get('/api/v1/accounts/balance-transactions/page?page=0&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries).toEqual(legacy.body.slice(0, 2));

    const second = await request(app.getHttpServer())
      .get('/api/v1/accounts/balance-transactions/page?page=1&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    expect(second.body.entries).toEqual(legacy.body.slice(2));

    const otherUser = await request(app.getHttpServer())
      .get('/api/v1/accounts/balance-transactions/page?pageSize=100')
      .set(auth(tokenB))
      .expect(200);
    expect(otherUser.body.total).toBe(1);
    expect(otherUser.body.entries).toHaveLength(1);

    await request(app.getHttpServer())
      .get('/api/v1/accounts/balance-transactions/page?page=-1')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/accounts/balance-transactions/page?pageSize=101')
      .set(auth(tokenA))
      .expect(400);
  });
});

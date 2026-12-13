/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';

jest.setTimeout(30000);

describe('Investment valuations pagination rollout', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let userAId: string;
  let userBId: string;
  let tokenA: string;
  let tokenB: string;
  let investmentAId: string;
  let investmentBId: string;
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

  async function createInvestment(token: string, name: string) {
    const account = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(token))
      .send({
        name: `Conta ${name}`,
        accountType: 'INVESTMENT',
        initialBalanceCents: 0,
        initialBalanceDate: '2026-01-01',
      })
      .expect(201);
    const investment = await request(app.getHttpServer())
      .post('/api/v1/investments')
      .set(auth(token))
      .send({ accountId: account.body.id, name, description: null })
      .expect(201);
    return investment.body.id as string;
  }

  async function createValuation(
    token: string,
    investmentId: string,
    date: string,
  ) {
    await request(app.getHttpServer())
      .post(`/api/v1/investments/${investmentId}/valuations`)
      .set(auth(token))
      .send({ valuationDate: date, observedBalanceCents: 10000, notes: null })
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
      `investment-valuations-page-a-${suffix}@example.test`,
    );
    const userB = await createUser(
      `investment-valuations-page-b-${suffix}@example.test`,
    );
    userAId = userA.id;
    userBId = userB.id;
    tokenA = userA.token;
    tokenB = userB.token;
    investmentAId = await createInvestment(tokenA, 'Investimento A');
    investmentBId = await createInvestment(tokenB, 'Investimento B');
    await createValuation(tokenA, investmentAId, '2026-12-10');
    await createValuation(tokenA, investmentAId, '2026-12-11');
    await createValuation(tokenA, investmentAId, '2026-12-12');
    await createValuation(tokenB, investmentBId, '2026-12-12');
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (database && ids.length) {
      await database.query(
        'DELETE FROM public.financial_change_log WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.investment_valuations WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.investments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.accounts WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.profiles WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.app_users WHERE id=ANY($1::uuid[])',
        [ids],
      );
    }
    await app?.close();
  });

  it('preserves the legacy array route and returns bounded pages', async () => {
    const legacy = await request(app.getHttpServer())
      .get('/api/v1/investments/valuations/active')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(3);
    const first = await request(app.getHttpServer())
      .get('/api/v1/investments/valuations/active/page?page=0&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    const second = await request(app.getHttpServer())
      .get('/api/v1/investments/valuations/active/page?page=1&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries).toHaveLength(2);
    expect(second.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(second.body.entries).toHaveLength(1);
  });

  it('isolates pages by user and validates bounds', async () => {
    const otherUser = await request(app.getHttpServer())
      .get('/api/v1/investments/valuations/active/page?page=0&pageSize=100')
      .set(auth(tokenB))
      .expect(200);
    expect(otherUser.body.total).toBe(1);
    expect(otherUser.body.entries).toHaveLength(1);
    await request(app.getHttpServer())
      .get('/api/v1/investments/valuations/active/page?page=-1&pageSize=10')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/investments/valuations/active/page?page=0&pageSize=101')
      .set(auth(tokenA))
      .expect(400);
  });

  it('paginates investment history and rejects cross-user resource access', async () => {
    const legacy = await request(app.getHttpServer())
      .get(`/api/v1/investments/${investmentAId}/valuations`)
      .set(auth(tokenA))
      .expect(200);
    expect(legacy.body).toHaveLength(3);
    const first = await request(app.getHttpServer())
      .get(
        `/api/v1/investments/${investmentAId}/valuations/page?page=0&pageSize=2`,
      )
      .set(auth(tokenA))
      .expect(200);
    const second = await request(app.getHttpServer())
      .get(
        `/api/v1/investments/${investmentAId}/valuations/page?page=1&pageSize=2`,
      )
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries).toHaveLength(2);
    expect(second.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(second.body.entries).toHaveLength(1);
    await request(app.getHttpServer())
      .get(`/api/v1/investments/${investmentAId}/valuations/page`)
      .set(auth(tokenB))
      .expect(404);
  });
});

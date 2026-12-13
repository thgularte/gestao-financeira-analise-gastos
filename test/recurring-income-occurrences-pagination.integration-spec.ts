/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';

jest.setTimeout(30000);

describe('Recurring income occurrences pagination rollout', () => {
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

  async function createIncomeRules(
    token: string,
    prefix: string,
    count: number,
  ) {
    const source = await request(app.getHttpServer())
      .post('/api/v1/income-sources')
      .set(auth(token))
      .send({ name: `Fonte ${prefix}` })
      .expect(201);
    for (let index = 1; index <= count; index += 1) {
      await request(app.getHttpServer())
        .post('/api/v1/recurring-incomes')
        .set(auth(token))
        .send({
          name: `${prefix} ${index}`,
          amountCents: 5000,
          incomeSourceId: source.body.id,
          expectedDay: 20,
          startsOn: '2026-12-01',
          isActive: true,
        })
        .expect(201);
    }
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
      `recurring-occurrences-page-a-${suffix}@example.test`,
    );
    const userB = await createUser(
      `recurring-occurrences-page-b-${suffix}@example.test`,
    );
    userAId = userA.id;
    userBId = userB.id;
    tokenA = userA.token;
    tokenB = userB.token;
    await createIncomeRules(tokenA, 'Renda A', 3);
    await createIncomeRules(tokenB, 'Renda B', 1);
    await Promise.all(
      [tokenA, tokenB].map((token) =>
        request(app.getHttpServer())
          .post('/api/v1/recurring-income-occurrences/generate')
          .set(auth(token))
          .send({ month: '2026-12-01' })
          .expect(200),
      ),
    );
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (database && ids.length) {
      await database.query(
        'DELETE FROM public.financial_change_log WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.recurring_income_occurrences WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.recurring_incomes WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.income_sources WHERE user_id=ANY($1::uuid[])',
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

  it('preserves the monthly array route and returns bounded pages', async () => {
    const legacy = await request(app.getHttpServer())
      .get('/api/v1/recurring-income-occurrences?month=2026-12-01')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(3);
    const first = await request(app.getHttpServer())
      .get(
        '/api/v1/recurring-income-occurrences/page?month=2026-12-01&page=0&pageSize=2',
      )
      .set(auth(tokenA))
      .expect(200);
    const second = await request(app.getHttpServer())
      .get(
        '/api/v1/recurring-income-occurrences/page?month=2026-12-01&page=1&pageSize=2',
      )
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries).toHaveLength(2);
    expect(second.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(second.body.entries).toHaveLength(1);
  });

  it('isolates months and users and rejects invalid bounds', async () => {
    const otherUser = await request(app.getHttpServer())
      .get('/api/v1/recurring-income-occurrences/page?month=2026-12-01')
      .set(auth(tokenB))
      .expect(200);
    expect(otherUser.body.total).toBe(1);
    const otherMonth = await request(app.getHttpServer())
      .get('/api/v1/recurring-income-occurrences/page?month=2027-01-01')
      .set(auth(tokenA))
      .expect(200);
    expect(otherMonth.body.total).toBe(0);
    await request(app.getHttpServer())
      .get(
        '/api/v1/recurring-income-occurrences/page?month=2026-12-01&page=-1&pageSize=2',
      )
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get(
        '/api/v1/recurring-income-occurrences/page?month=2026-12-01&page=0&pageSize=101',
      )
      .set(auth(tokenA))
      .expect(400);
  });
});

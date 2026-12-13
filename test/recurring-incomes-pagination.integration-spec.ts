/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';

jest.setTimeout(30000);

describe('Recurring incomes pagination rollout', () => {
  let app: INestApplication;
  let tokenA: string;
  let tokenB: string;
  let sourceA: string;
  let sourceB: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createUser(email: string) {
    await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email, password })
      .expect(201);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email, password })
      .expect(200);
    return login.body.accessToken as string;
  }

  async function createSource(token: string, name: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/income-sources')
      .set(auth(token))
      .send({ name })
      .expect(201);
    return response.body.id as string;
  }

  async function createRecurringIncome(
    token: string,
    sourceId: string,
    name: string,
  ) {
    await request(app.getHttpServer())
      .post('/api/v1/recurring-incomes')
      .set(auth(token))
      .send({
        name,
        amountCents: 50000,
        incomeSourceId: sourceId,
        expectedDay: 5,
        startsOn: '2026-12-01',
        isActive: true,
      })
      .expect(201);
  }

  beforeAll(async () => {
    if (process.env.DATABASE_NAME !== 'db_finance_app_teste')
      throw new Error('Requires db_finance_app_teste');

    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();

    const database = app.get(DatabaseService);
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

    tokenA = await createUser(
      `recurring-incomes-page-a-${suffix}@example.test`,
    );
    tokenB = await createUser(
      `recurring-incomes-page-b-${suffix}@example.test`,
    );
    [sourceA, sourceB] = await Promise.all([
      createSource(tokenA, 'Fonte recorrente A'),
      createSource(tokenB, 'Fonte recorrente B'),
    ]);
    await Promise.all([
      createRecurringIncome(tokenA, sourceA, 'Receita recorrente A 1'),
      createRecurringIncome(tokenA, sourceA, 'Receita recorrente A 2'),
      createRecurringIncome(tokenA, sourceA, 'Receita recorrente A 3'),
      createRecurringIncome(tokenB, sourceB, 'Receita recorrente B'),
    ]);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('preserves the legacy array route and returns bounded pages', async () => {
    const legacy = await request(app.getHttpServer())
      .get('/api/v1/recurring-incomes')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(3);

    const first = await request(app.getHttpServer())
      .get('/api/v1/recurring-incomes/page?page=0&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    const second = await request(app.getHttpServer())
      .get('/api/v1/recurring-incomes/page?page=1&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries).toHaveLength(2);
    expect(second.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(second.body.entries).toHaveLength(1);
    expect(first.body.entries[0].id).not.toBe(second.body.entries[0].id);
  });

  it('keeps pages isolated by user and validates bounds', async () => {
    const otherUser = await request(app.getHttpServer())
      .get('/api/v1/recurring-incomes/page?page=0&pageSize=100')
      .set(auth(tokenB))
      .expect(200);
    expect(otherUser.body.total).toBe(1);
    expect(otherUser.body.entries).toHaveLength(1);

    await request(app.getHttpServer())
      .get('/api/v1/recurring-incomes/page?page=-1&pageSize=10')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/recurring-incomes/page?page=0&pageSize=101')
      .set(auth(tokenA))
      .expect(400);
  });
});

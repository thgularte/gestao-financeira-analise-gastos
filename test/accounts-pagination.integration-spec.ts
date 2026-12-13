/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';
import { setupOpenApi } from '../src/openapi';

jest.setTimeout(30000);

describe('Accounts pagination rollout', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let tokenA: string;
  let tokenB: string;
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

  async function createAccount(token: string, name: string) {
    await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(token))
      .send({
        name,
        accountType: 'CHECKING',
        initialBalanceCents: 0,
        initialBalanceDate: '2026-12-13',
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
    setupOpenApi(app);
    await app.init();
    db = app.get(DatabaseService);

    const identity = await db.query<{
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

    tokenA = await createUser(`accounts-page-a-${suffix}@example.test`);
    tokenB = await createUser(`accounts-page-b-${suffix}@example.test`);
    await Promise.all([
      createAccount(tokenA, 'Conta página A 1'),
      createAccount(tokenA, 'Conta página A 2'),
      createAccount(tokenA, 'Conta página A 3'),
      createAccount(tokenB, 'Conta página B'),
    ]);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('preserves the legacy array route and returns bounded pages on the additive route', async () => {
    const legacy = await request(app.getHttpServer())
      .get('/api/v1/accounts')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(3);

    const first = await request(app.getHttpServer())
      .get('/api/v1/accounts/page?page=0&pageSize=2')
      .set(auth(tokenA));
    if (first.status !== 200)
      throw new Error(`First page failed: ${JSON.stringify(first.body)}`);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries).toHaveLength(2);

    const second = await request(app.getHttpServer())
      .get('/api/v1/accounts/page?page=1&pageSize=2')
      .set(auth(tokenA));
    if (second.status !== 200)
      throw new Error(`Second page failed: ${JSON.stringify(second.body)}`);
    expect(second.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(second.body.entries).toHaveLength(1);
    expect(first.body.entries[0].id).not.toBe(second.body.entries[0].id);
  });

  it('keeps pagination isolated by user and validates bounds', async () => {
    const otherUser = await request(app.getHttpServer())
      .get('/api/v1/accounts/page?page=0&pageSize=100')
      .set(auth(tokenB))
      .expect(200);
    expect(otherUser.body.total).toBe(1);
    expect(otherUser.body.entries).toHaveLength(1);

    await request(app.getHttpServer())
      .get('/api/v1/accounts/page?page=-1&pageSize=10')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/accounts/page?page=0&pageSize=101')
      .set(auth(tokenA))
      .expect(400);
  });
});

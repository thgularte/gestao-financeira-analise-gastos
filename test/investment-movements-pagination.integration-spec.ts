/* eslint-disable
  @typescript-eslint/no-unsafe-assignment,
  @typescript-eslint/no-unsafe-member-access,
  @typescript-eslint/no-unsafe-argument
*/
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';
import { setupOpenApi } from '../src/openapi';

jest.setTimeout(30000);

describe('Investment movements pagination integration (local PostgreSQL)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let userA: string;
  let userB: string;
  let tokenA: string;
  let tokenB: string;
  let sourceA: string;
  let destinationA: string;
  let sourceB: string;
  let destinationB: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const emails = [
    `movement-page-a-${suffix}@example.test`,
    `movement-page-b-${suffix}@example.test`,
  ];
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const today = new Date().toISOString().slice(0, 10);

  async function createAccount(
    token: string,
    name: string,
    accountType: 'CHECKING' | 'INVESTMENT',
  ) {
    const result = await request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(token))
      .send({
        name,
        accountType,
        initialBalanceCents: 100000,
        initialBalanceDate: today,
      })
      .expect(201);
    return result.body.id as string;
  }

  async function createMovement(
    token: string,
    sourceAccountId: string,
    destinationAccountId: string,
    description: string,
  ) {
    return request(app.getHttpServer())
      .post('/api/v1/investments/movements')
      .set(auth(token))
      .send({
        transactionDate: today,
        description,
        amountCents: 1000,
        sourceAccountId,
        destinationAccountId,
      })
      .expect(201);
  }

  beforeAll(async () => {
    if (process.env.DATABASE_NAME !== 'db_finance_app_teste') {
      throw new Error(
        'Integration fixtures require DATABASE_NAME=db_finance_app_teste.',
      );
    }
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    setupOpenApi(app);
    await app.init();
    database = app.get(DatabaseService);

    const destination = await database.query<{
      database_name: string;
      server_address: string | null;
      server_port: number;
    }>(
      `SELECT current_database() AS database_name, inet_server_addr()::text AS server_address, inet_server_port() AS server_port`,
    );
    const connection = destination.rows[0];
    if (
      connection.database_name !== 'db_finance_app_teste' ||
      !/^(127\.0\.0\.1\/32|::1\/128)$/.test(connection.server_address ?? '') ||
      connection.server_port !== 5432
    ) {
      throw new Error(
        'Integration fixtures require local db_finance_app_teste on port 5432.',
      );
    }

    const signupA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: emails[0], password })
      .expect(201);
    const signupB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: emails[1], password })
      .expect(201);
    userA = signupA.body.user.id;
    userB = signupB.body.user.id;
    const [loginA, loginB] = await Promise.all(
      emails.map((email) =>
        request(app.getHttpServer())
          .post('/api/v1/auth/sign-in')
          .send({ email, password })
          .expect(200),
      ),
    );
    tokenA = loginA.body.accessToken;
    tokenB = loginB.body.accessToken;
    sourceA = await createAccount(tokenA, 'Origem A', 'CHECKING');
    destinationA = await createAccount(tokenA, 'Investimento A', 'INVESTMENT');
    sourceB = await createAccount(tokenB, 'Origem B', 'CHECKING');
    destinationB = await createAccount(tokenB, 'Investimento B', 'INVESTMENT');
  });

  afterAll(async () => {
    const userIds = [userA, userB].filter(Boolean);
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
        'DELETE FROM public.investments WHERE user_id=ANY($1::uuid[])',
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

  it('paginates active movements with stable order, bounds, and user isolation while retaining the array route', async () => {
    await createMovement(tokenA, sourceA, destinationA, 'Aporte A1');
    await createMovement(tokenA, sourceA, destinationA, 'Aporte A2');
    await createMovement(tokenB, sourceB, destinationB, 'Aporte B');

    const legacy = await request(app.getHttpServer())
      .get('/api/v1/investments/movements/active')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(2);

    const first = await request(app.getHttpServer())
      .get('/api/v1/investments/movements/active/page?page=0&pageSize=1')
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 1, total: 2 });
    expect(first.body.entries).toHaveLength(1);
    expect(first.body.entries[0].description).toBe('Aporte A2');

    const second = await request(app.getHttpServer())
      .get('/api/v1/investments/movements/active/page?page=1&pageSize=1')
      .set(auth(tokenA))
      .expect(200);
    expect(second.body.entries).toHaveLength(1);
    expect(second.body.entries[0].description).toBe('Aporte A1');

    const empty = await request(app.getHttpServer())
      .get('/api/v1/investments/movements/active/page?page=3&pageSize=1')
      .set(auth(tokenA))
      .expect(200);
    expect(empty.body).toMatchObject({
      page: 3,
      pageSize: 1,
      total: 2,
      entries: [],
    });
    await request(app.getHttpServer())
      .get('/api/v1/investments/movements/active/page?page=-1')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/investments/movements/active/page?pageSize=101')
      .set(auth(tokenA))
      .expect(400);
    const userBPage = await request(app.getHttpServer())
      .get('/api/v1/investments/movements/active/page')
      .set(auth(tokenB))
      .expect(200);
    expect(userBPage.body.total).toBe(1);
    expect(userBPage.body.entries[0].description).toBe('Aporte B');
  });
});

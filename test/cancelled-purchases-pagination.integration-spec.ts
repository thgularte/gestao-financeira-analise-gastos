/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';

jest.setTimeout(30000);

describe('Cancelled card purchases pagination rollout', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let userAId: string;
  let userBId: string;
  let tokenA: string;
  let tokenB: string;
  let cardAId: string;
  let cardBId: string;
  let categoryAId: string;
  let categoryBId: string;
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
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(login.body.accessToken as string))
      .send({ name: 'Fixture paginação' })
      .expect(201);
    return {
      id: signup.body.user.id as string,
      token: login.body.accessToken as string,
    };
  }

  async function createCancelledPurchase(
    token: string,
    cardId: string,
    categoryId: string,
    description: string,
  ) {
    const purchase = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardId}/purchases`)
      .set(auth(token))
      .send({
        purchaseDate: '2026-11-21',
        description,
        totalAmountCents: 100,
        categoryId,
        isEssential: false,
        installmentCount: 3,
        firstStatementMonth: '2027-05-01',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/cards/purchases/${purchase.body.id}/cancel`)
      .set(auth(token))
      .send({ reason: 'Fixture isolada de paginação' })
      .expect(204);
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
      `cancelled-purchase-page-a-${suffix}@example.test`,
    );
    const userB = await createUser(
      `cancelled-purchase-page-b-${suffix}@example.test`,
    );
    userAId = userA.id;
    userBId = userB.id;
    tokenA = userA.token;
    tokenB = userB.token;
    const cardA = await request(app.getHttpServer())
      .post('/api/v1/cards')
      .set(auth(tokenA))
      .send({ name: 'Cartão fixture A', closingDay: 25, dueDay: 5 })
      .expect(201);
    const cardB = await request(app.getHttpServer())
      .post('/api/v1/cards')
      .set(auth(tokenB))
      .send({ name: 'Cartão fixture B', closingDay: 25, dueDay: 5 })
      .expect(201);
    cardAId = cardA.body.id as string;
    cardBId = cardB.body.id as string;
    const categoryA = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set(auth(tokenA))
      .send({ name: 'Categoria fixture A' })
      .expect(201);
    const categoryB = await request(app.getHttpServer())
      .post('/api/v1/categories')
      .set(auth(tokenB))
      .send({ name: 'Categoria fixture B' })
      .expect(201);
    categoryAId = categoryA.body.id as string;
    categoryBId = categoryB.body.id as string;

    await createCancelledPurchase(tokenA, cardAId, categoryAId, 'Compra A 1');
    await createCancelledPurchase(tokenA, cardAId, categoryAId, 'Compra A 2');
    await createCancelledPurchase(tokenA, cardAId, categoryAId, 'Compra A 3');
    await createCancelledPurchase(tokenB, cardBId, categoryBId, 'Compra B');
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (database && ids.length) {
      await database.query(
        'DELETE FROM public.financial_change_log WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.credit_installments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.credit_purchases WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.card_statements WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.cards WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.categories WHERE user_id=ANY($1::uuid[])',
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
      .get('/api/v1/cards/purchases/cancelled')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(3);

    const first = await request(app.getHttpServer())
      .get('/api/v1/cards/purchases/cancelled/page?page=0&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    const second = await request(app.getHttpServer())
      .get('/api/v1/cards/purchases/cancelled/page?page=1&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries).toHaveLength(2);
    expect(second.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(second.body.entries).toHaveLength(1);
  });

  it('isolates pages by user and rejects invalid bounds', async () => {
    const otherUser = await request(app.getHttpServer())
      .get('/api/v1/cards/purchases/cancelled/page?page=0&pageSize=100')
      .set(auth(tokenB))
      .expect(200);
    expect(otherUser.body.total).toBe(1);
    expect(otherUser.body.entries).toHaveLength(1);
    await request(app.getHttpServer())
      .get('/api/v1/cards/purchases/cancelled/page?page=-1&pageSize=10')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/cards/purchases/cancelled/page?page=0&pageSize=101')
      .set(auth(tokenA))
      .expect(400);
  });
});

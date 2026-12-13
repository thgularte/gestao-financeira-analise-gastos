/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';

jest.setTimeout(30000);

describe('Card statements pagination rollout', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let userAId: string;
  let userBId: string;
  let tokenA: string;
  let tokenB: string;
  let cardAId: string;
  let cardBId: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const emails = [
    `statement-page-a-${suffix}@example.test`,
    `statement-page-b-${suffix}@example.test`,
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

  async function createCard(token: string, name: string) {
    const card = await request(app.getHttpServer())
      .post('/api/v1/cards')
      .set(auth(token))
      .send({ name, closingDay: 10, dueDay: 20 })
      .expect(201);
    return card.body.id as string;
  }

  async function insertStatement(
    userId: string,
    cardId: string,
    month: string,
  ) {
    await database.query(
      `INSERT INTO public.card_statements
        (user_id,card_id,statement_month,closing_date,due_date,status)
       VALUES ($1,$2,$3::date,($3::date+10),($3::date+20),'CLOSED')`,
      [userId, cardId, month],
    );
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
    cardAId = await createCard(tokenA, 'Cartão faturas página A');
    cardBId = await createCard(tokenB, 'Cartão faturas página B');
    await insertStatement(userAId, cardAId, '2026-10-01');
    await insertStatement(userAId, cardAId, '2026-11-01');
    await insertStatement(userAId, cardAId, '2026-12-01');
    await insertStatement(userBId, cardBId, '2026-12-01');
  });

  afterAll(async () => {
    const userIds = [userAId, userBId].filter(Boolean);
    if (database && userIds.length) {
      await database.query(
        'DELETE FROM public.card_statements WHERE user_id=ANY($1::uuid[])',
        [userIds],
      );
      await database.query(
        'DELETE FROM public.cards WHERE user_id=ANY($1::uuid[])',
        [userIds],
      );
      await database.query(
        'DELETE FROM public.app_users WHERE id=ANY($1::uuid[])',
        [userIds],
      );
    }
    await app?.close();
  });

  it('preserves the array route and pages enriched statements with stable user isolation', async () => {
    const legacy = await request(app.getHttpServer())
      .get('/api/v1/card-statements?today=2026-12-13')
      .set(auth(tokenA))
      .expect(200);
    expect(Array.isArray(legacy.body)).toBe(true);
    expect(legacy.body).toHaveLength(3);

    const first = await request(app.getHttpServer())
      .get('/api/v1/card-statements/page?today=2026-12-13&page=0&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    expect(first.body).toMatchObject({ page: 0, pageSize: 2, total: 3 });
    expect(first.body.entries.map((entry: { id: string }) => entry.id)).toEqual(
      legacy.body.slice(0, 2).map((entry: { id: string }) => entry.id),
    );

    const second = await request(app.getHttpServer())
      .get('/api/v1/card-statements/page?today=2026-12-13&page=1&pageSize=2')
      .set(auth(tokenA))
      .expect(200);
    expect(second.body.entries).toHaveLength(1);
    expect(second.body.entries[0].id).toBe(legacy.body[2].id);

    const otherUser = await request(app.getHttpServer())
      .get('/api/v1/card-statements/page?today=2026-12-13&pageSize=100')
      .set(auth(tokenB))
      .expect(200);
    expect(otherUser.body.total).toBe(1);
    expect(otherUser.body.entries[0].cardId).toBe(cardBId);

    const empty = await request(app.getHttpServer())
      .get('/api/v1/card-statements/page?today=2026-12-13&page=3&pageSize=1')
      .set(auth(tokenA))
      .expect(200);
    expect(empty.body).toMatchObject({
      page: 3,
      pageSize: 1,
      total: 3,
      entries: [],
    });
    await request(app.getHttpServer())
      .get('/api/v1/card-statements/page?today=2026-12-13&page=-1')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/card-statements/page?today=2026-12-13&pageSize=101')
      .set(auth(tokenA))
      .expect(400);
  });
});

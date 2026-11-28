import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(30000);

interface IdResponse {
  id: string;
}

const responseBody = <T>(response: { body: unknown }): T => response.body as T;

describe('Financial API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let tokenA: string;
  let tokenB: string;
  let accountA: string;
  let secondAccountA: string;
  let accountB: string;
  let categoryExpenseA: string;
  let categoryIncomeA: string;
  let categoryB: string;
  let incomeSourceA: string;
  let incomeSourceB: string;
  let cardA: string;
  let cardB: string;
  let transactionB: string;
  const databasePath = join(process.cwd(), 'prisma', 'test-e2e.db');

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    if (existsSync(databasePath)) rmSync(databasePath);
    execFileSync(
      process.execPath,
      [
        join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js'),
        'migrate',
        'deploy',
      ],
      {
        cwd: process.cwd(),
        env: process.env,
        stdio: 'pipe',
      },
    );

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await app?.close();
    if (existsSync(databasePath)) rmSync(databasePath);
  });

  it('keeps root public and protects domain routes', async () => {
    await request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
    await request(app.getHttpServer()).get('/accounts').expect(401);
    await request(app.getHttpServer())
      .get('/accounts')
      .set(auth('invalid-token'))
      .expect(401);
  });

  it('validates registration and never returns password data', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .send({ name: 'Invalid', email: 'not-an-email', password: 'password123' })
      .expect(400);

    const userA = await request(app.getHttpServer())
      .post('/users')
      .send({ name: 'User A', email: 'a@example.com', password: 'password123' })
      .expect(201);
    const userB = await request(app.getHttpServer())
      .post('/users')
      .send({ name: 'User B', email: 'b@example.com', password: 'password123' })
      .expect(201);

    expect(JSON.stringify(userA.body)).not.toMatch(/password/i);
    expect(JSON.stringify(userB.body)).not.toMatch(/password/i);
  });

  it('handles valid and invalid login safely', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'a@example.com', password: 'wrong-password' })
      .expect(401);

    const loginA = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'a@example.com', password: 'password123' })
      .expect(201);
    const loginB = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'b@example.com', password: 'password123' })
      .expect(201);

    tokenA = responseBody<{ access_token: string }>(loginA).access_token;
    tokenB = responseBody<{ access_token: string }>(loginB).access_token;
    expect(tokenA).toBeTruthy();
    expect(JSON.stringify(loginA.body)).not.toMatch(/password/i);

    const profile = await request(app.getHttpServer())
      .get('/users/me')
      .set(auth(tokenA))
      .expect(200);
    expect(responseBody<{ email: string }>(profile).email).toBe(
      'a@example.com',
    );
    expect(JSON.stringify(profile.body)).not.toMatch(/password/i);

    const updated = await request(app.getHttpServer())
      .patch('/users/me')
      .set(auth(tokenA))
      .send({ name: 'User A Updated' })
      .expect(200);
    expect(JSON.stringify(updated.body)).not.toMatch(/password/i);
  });

  it('creates owned resources and preserves integer cents exactly', async () => {
    const first = await request(app.getHttpServer())
      .post('/accounts')
      .set(auth(tokenA))
      .send({
        name: 'Banco do Brasil',
        type: 'CHECKING_ACCOUNT',
        initialBalance: 10,
      })
      .expect(201);
    const second = await request(app.getHttpServer())
      .post('/accounts')
      .set(auth(tokenA))
      .send({ name: 'Outra conta', type: 'SAVINGS', initialBalance: 20 })
      .expect(201);
    const foreign = await request(app.getHttpServer())
      .post('/accounts')
      .set(auth(tokenB))
      .send({ name: 'Conta B', type: 'PAYMENT_ACCOUNT' })
      .expect(201);

    const firstBody = responseBody<IdResponse & { initialBalance: number }>(
      first,
    );
    const secondBody = responseBody<IdResponse & { initialBalance: number }>(
      second,
    );
    accountA = firstBody.id;
    secondAccountA = secondBody.id;
    accountB = responseBody<IdResponse>(foreign).id;
    expect(firstBody.initialBalance).toBe(10);
    expect(secondBody.initialBalance).toBe(20);

    categoryExpenseA = responseBody<IdResponse>(
      await request(app.getHttpServer())
        .post('/categories')
        .set(auth(tokenA))
        .send({ name: 'Software', type: 'EXPENSE' })
        .expect(201),
    ).id;
    categoryIncomeA = responseBody<IdResponse>(
      await request(app.getHttpServer())
        .post('/categories')
        .set(auth(tokenA))
        .send({ name: 'Income', type: 'INCOME' })
        .expect(201),
    ).id;
    categoryB = responseBody<IdResponse>(
      await request(app.getHttpServer())
        .post('/categories')
        .set(auth(tokenB))
        .send({ name: 'Foreign', type: 'BOTH' })
        .expect(201),
    ).id;

    const parentCategory = await request(app.getHttpServer())
      .post('/categories')
      .set(auth(tokenA))
      .send({ name: 'Food', type: 'EXPENSE' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/categories')
      .set(auth(tokenA))
      .send({
        name: 'Groceries',
        type: 'EXPENSE',
        parentId: responseBody<IdResponse>(parentCategory).id,
      })
      .expect(201);

    incomeSourceA = responseBody<IdResponse>(
      await request(app.getHttpServer())
        .post('/income-sources')
        .set(auth(tokenA))
        .send({
          name: 'Bolsa Mestrado',
          type: 'SCHOLARSHIP',
          recurring: true,
          frequency: 'MONTHLY',
        })
        .expect(201),
    ).id;
    incomeSourceB = responseBody<IdResponse>(
      await request(app.getHttpServer())
        .post('/income-sources')
        .set(auth(tokenB))
        .send({
          name: 'Salary B',
          type: 'SALARY',
          recurring: true,
          frequency: 'MONTHLY',
        })
        .expect(201),
    ).id;

    cardA = responseBody<IdResponse>(
      await request(app.getHttpServer())
        .post('/cards')
        .set(auth(tokenA))
        .send({ name: 'Nubank', limit: 500000, closingDay: 20, dueDay: 27 })
        .expect(201),
    ).id;
    cardB = responseBody<IdResponse>(
      await request(app.getHttpServer())
        .post('/cards')
        .set(auth(tokenB))
        .send({ name: 'Card B', limit: 100000, closingDay: 10, dueDay: 17 })
        .expect(201),
    ).id;
  });

  it('rejects invalid UUID, enum, day and extra fields', async () => {
    await request(app.getHttpServer())
      .get('/accounts/not-a-uuid')
      .set(auth(tokenA))
      .expect(400);
    await request(app.getHttpServer())
      .post('/accounts')
      .set(auth(tokenA))
      .send({ name: 'Bad', type: 'INVALID' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/cards')
      .set(auth(tokenA))
      .send({ name: 'Bad', limit: 100, closingDay: 0, dueDay: 32 })
      .expect(400);
    await request(app.getHttpServer())
      .post('/accounts')
      .set(auth(tokenA))
      .send({ name: 'Bad', type: 'CASH', userId: 'injected' })
      .expect(400);
  });

  it('enforces ownership for every domain resource', async () => {
    await request(app.getHttpServer())
      .get(`/accounts/${accountB}`)
      .set(auth(tokenA))
      .expect(404);
    await request(app.getHttpServer())
      .get(`/categories/${categoryB}`)
      .set(auth(tokenA))
      .expect(404);
    await request(app.getHttpServer())
      .get(`/cards/${cardB}`)
      .set(auth(tokenA))
      .expect(404);
    await request(app.getHttpServer())
      .get(`/income-sources/${incomeSourceB}`)
      .set(auth(tokenA))
      .expect(404);

    transactionB = responseBody<IdResponse>(
      await request(app.getHttpServer())
        .post('/transactions')
        .set(auth(tokenB))
        .send({
          type: 'INCOME',
          description: 'Income B',
          amount: 100,
          occurredAt: '2026-09-02',
          competenceDate: '2026-09-01',
          destinationAccountId: accountB,
        })
        .expect(201),
    ).id;
    await request(app.getHttpServer())
      .get(`/transactions/${transactionB}`)
      .set(auth(tokenA))
      .expect(404);
  });

  it('creates valid income, expenses and transfer in cents', async () => {
    const income = await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        type: 'INCOME',
        description: 'Bolsa Mestrado',
        amount: 210000,
        occurredAt: '2026-09-02',
        competenceDate: '2026-09-01',
        destinationAccountId: accountA,
        incomeSourceId: incomeSourceA,
        categoryId: categoryIncomeA,
      })
      .expect(201);
    expect(responseBody<{ amount: number }>(income).amount).toBe(210000);

    const credit = await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        type: 'EXPENSE',
        description: 'ChatGPT',
        amount: 10754,
        occurredAt: '2026-09-03',
        competenceDate: '2026-09-01',
        categoryId: categoryExpenseA,
        classification: 'ESSENTIAL',
        paymentMethod: 'CREDIT',
        cardId: cardA,
      })
      .expect(201);
    expect(responseBody<{ amount: number }>(credit).amount).toBe(10754);

    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        type: 'EXPENSE',
        description: 'Gasolina',
        amount: 5000,
        occurredAt: '2026-09-04',
        competenceDate: '2026-09-01',
        categoryId: categoryExpenseA,
        classification: 'ESSENTIAL',
        paymentMethod: 'DEBIT',
        originAccountId: accountA,
      })
      .expect(201);
    const transfer = await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        type: 'TRANSFER',
        description: 'Transferência entre contas',
        amount: 50000,
        occurredAt: '2026-09-05',
        competenceDate: '2026-09-01',
        originAccountId: accountA,
        destinationAccountId: secondAccountA,
        paymentMethod: 'BANK_TRANSFER',
      })
      .expect(201);
    expect(responseBody<{ type: string }>(transfer).type).toBe('TRANSFER');
  });

  it('rejects invalid transaction invariants and foreign relations', async () => {
    const base = {
      description: 'Invalid transaction',
      amount: 100,
      occurredAt: '2026-09-05',
      competenceDate: '2026-09-01',
    };

    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        type: 'TRANSFER',
        originAccountId: accountA,
        destinationAccountId: accountA,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({ ...base, type: 'EXPENSE', paymentMethod: 'CREDIT' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        cardId: cardB,
      })
      .expect(404);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        type: 'EXPENSE',
        paymentMethod: 'DEBIT',
        originAccountId: accountB,
      })
      .expect(404);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        type: 'EXPENSE',
        paymentMethod: 'DEBIT',
        originAccountId: accountA,
        categoryId: categoryB,
      })
      .expect(404);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        type: 'INCOME',
        destinationAccountId: accountA,
        incomeSourceId: incomeSourceB,
      })
      .expect(404);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        type: 'INCOME',
        destinationAccountId: accountA,
        categoryId: categoryExpenseA,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        type: 'EXPENSE',
        paymentMethod: 'DEBIT',
        originAccountId: accountA,
        categoryId: categoryIncomeA,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        type: 'INCOME',
        amount: 0,
        destinationAccountId: accountA,
      })
      .expect(400);
  });

  it('reserves account balance, records the payment and releases the remainder', async () => {
    const reservation = await request(app.getHttpServer())
      .post('/expense-reservations')
      .set(auth(tokenA))
      .send({
        description: 'Conta de energia',
        reservedAmount: 30000,
        dueDate: '2026-09-20',
        accountId: accountA,
        categoryId: categoryExpenseA,
      })
      .expect(201);
    const reservationId = responseBody<IdResponse>(reservation).id;

    expect(
      responseBody<{
        paidAmount: number;
        remainingAmount: number;
        reservedBalance: number;
      }>(reservation),
    ).toMatchObject({
      paidAmount: 0,
      remainingAmount: 30000,
      reservedBalance: 30000,
    });

    const beforePayment = await request(app.getHttpServer())
      .get(`/accounts/${accountA}`)
      .set(auth(tokenA))
      .expect(200);
    expect(
      responseBody<{
        currentBalance: number;
        reservedBalance: number;
        availableBalance: number;
      }>(beforePayment),
    ).toMatchObject({
      currentBalance: 155010,
      reservedBalance: 30000,
      availableBalance: 125010,
    });

    const payment = await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        type: 'EXPENSE',
        description: 'Pagamento da conta de energia',
        amount: 24750,
        occurredAt: '2026-09-20',
        competenceDate: '2026-09-01',
        paymentMethod: 'PIX',
        originAccountId: accountA,
        expenseReservationId: reservationId,
      })
      .expect(201);
    const paymentId = responseBody<IdResponse>(payment).id;

    const afterPayment = await request(app.getHttpServer())
      .get(`/accounts/${accountA}`)
      .set(auth(tokenA))
      .expect(200);
    expect(
      responseBody<{
        currentBalance: number;
        reservedBalance: number;
        availableBalance: number;
      }>(afterPayment),
    ).toMatchObject({
      currentBalance: 130260,
      reservedBalance: 5250,
      availableBalance: 125010,
    });

    const settled = await request(app.getHttpServer())
      .patch(`/expense-reservations/${reservationId}`)
      .set(auth(tokenA))
      .send({ status: 'SETTLED' })
      .expect(200);
    expect(
      responseBody<{
        paidAmount: number;
        remainingAmount: number;
        releasedAmount: number;
        reservedBalance: number;
      }>(settled),
    ).toMatchObject({
      paidAmount: 24750,
      remainingAmount: 5250,
      releasedAmount: 5250,
      reservedBalance: 0,
    });

    await request(app.getHttpServer())
      .patch(`/transactions/${paymentId}`)
      .set(auth(tokenA))
      .send({ notes: 'Comprovante conferido' })
      .expect(200);

    const afterSettlement = await request(app.getHttpServer())
      .get(`/accounts/${accountA}`)
      .set(auth(tokenA))
      .expect(200);
    expect(
      responseBody<{
        currentBalance: number;
        reservedBalance: number;
        availableBalance: number;
      }>(afterSettlement),
    ).toMatchObject({
      currentBalance: 130260,
      reservedBalance: 0,
      availableBalance: 130260,
    });
  });

  it('enforces ownership and account consistency for reservations', async () => {
    await request(app.getHttpServer())
      .post('/expense-reservations')
      .set(auth(tokenA))
      .send({
        description: 'Reserva em conta estrangeira',
        reservedAmount: 100,
        dueDate: '2026-09-20',
        accountId: accountB,
      })
      .expect(404);

    const reservation = await request(app.getHttpServer())
      .post('/expense-reservations')
      .set(auth(tokenA))
      .send({
        description: 'Aluguel',
        reservedAmount: 100000,
        dueDate: '2026-09-30',
        accountId: accountA,
      })
      .expect(201);
    const reservationId = responseBody<IdResponse>(reservation).id;

    const base = {
      type: 'EXPENSE',
      description: 'Pagamento inválido',
      amount: 100,
      occurredAt: '2026-09-20',
      competenceDate: '2026-09-01',
      expenseReservationId: reservationId,
    };
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({
        ...base,
        paymentMethod: 'PIX',
        originAccountId: secondAccountA,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post('/transactions')
      .set(auth(tokenA))
      .send({ ...base, paymentMethod: 'CREDIT', cardId: cardA })
      .expect(400);
  });

  it('soft-deletes resources that are referenced by financial history', async () => {
    const account = await request(app.getHttpServer())
      .delete(`/accounts/${accountA}`)
      .set(auth(tokenA))
      .expect(200);
    const category = await request(app.getHttpServer())
      .delete(`/categories/${categoryExpenseA}`)
      .set(auth(tokenA))
      .expect(200);
    const source = await request(app.getHttpServer())
      .delete(`/income-sources/${incomeSourceA}`)
      .set(auth(tokenA))
      .expect(200);
    const card = await request(app.getHttpServer())
      .delete(`/cards/${cardA}`)
      .set(auth(tokenA))
      .expect(200);

    expect(responseBody<{ active: boolean }>(account).active).toBe(false);
    expect(responseBody<{ active: boolean }>(category).active).toBe(false);
    expect(responseBody<{ active: boolean }>(source).active).toBe(false);
    expect(responseBody<{ active: boolean }>(card).active).toBe(false);
  });
});

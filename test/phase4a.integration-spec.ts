/* eslint-disable
  @typescript-eslint/no-unsafe-assignment,
  @typescript-eslint/no-unsafe-member-access,
  @typescript-eslint/no-unsafe-argument,
  @typescript-eslint/no-unsafe-call
*/
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';
import { setupOpenApi } from '../src/openapi';

jest.setTimeout(30000);

describe('Finance API phase 4A (PostgreSQL fixed bills and recurring incomes)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let tokenA: string;
  let tokenB: string;
  let userA: string;
  let userB: string;
  let categoryA: string;
  let categoryB: string;
  let sourceA: string;
  let sourceB: string;
  let accountA: string;
  let accountB: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const anchor = new Date();
  const period = (offset: number) =>
    new Date(
      Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + offset, 1),
    )
      .toISOString()
      .slice(0, 10);
  const testMonth = period(2);
  const monthAfter = period(3);
  const monthTwoAfter = period(4);
  const monthThreeAfter = period(5);

  const createFixedBill = (overrides: Record<string, unknown> = {}) => ({
    name: 'Aluguel',
    categoryId: categoryA,
    estimatedAmountCents: 150000,
    expectedDay: 5,
    startsOn: testMonth,
    endsOn: null,
    isActive: true,
    ...overrides,
  });
  const createIncome = (overrides: Record<string, unknown> = {}) => ({
    name: 'Salário',
    description: null,
    amountCents: 500000,
    incomeSourceId: sourceA,
    sourceName: null,
    workName: null,
    expectedDay: 5,
    destinationAccountId: accountA,
    startsOn: testMonth,
    endsOn: null,
    isActive: true,
    ...overrides,
  });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    setupOpenApi(app);
    await app.init();
    db = app.get(DatabaseService);
    await db.query('SELECT 1');

    const signUpA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase4a-a-${suffix}@example.test`, password })
      .expect(201);
    const signUpB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase4a-b-${suffix}@example.test`, password })
      .expect(201);
    userA = signUpA.body.user.id;
    userB = signUpB.body.user.id;
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: `phase4a-a-${suffix}@example.test`, password })
      .expect(200);
    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: `phase4a-b-${suffix}@example.test`, password })
      .expect(200);
    tokenA = loginA.body.accessToken;
    tokenB = loginB.body.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenA))
      .send({ name: 'Phase 4A A' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenB))
      .send({ name: 'Phase 4A B' })
      .expect(201);
    categoryA = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenA))
        .send({ name: 'Moradia A' })
        .expect(201)
    ).body.id;
    categoryB = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenB))
        .send({ name: 'Moradia B' })
        .expect(201)
    ).body.id;
    sourceA = (
      await request(app.getHttpServer())
        .post('/api/v1/income-sources')
        .set(auth(tokenA))
        .send({ name: 'Salário A' })
        .expect(201)
    ).body.id;
    sourceB = (
      await request(app.getHttpServer())
        .post('/api/v1/income-sources')
        .set(auth(tokenB))
        .send({ name: 'Salário B' })
        .expect(201)
    ).body.id;
    accountA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Conta A',
          accountType: 'CHECKING',
          initialBalanceCents: 0,
          initialBalanceDate: `${testMonth.slice(0, 7)}-01`,
        })
        .expect(201)
    ).body.id;
    accountB = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenB))
        .send({
          name: 'Conta B',
          accountType: 'CHECKING',
          initialBalanceCents: 0,
          initialBalanceDate: `${testMonth.slice(0, 7)}-01`,
        })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    const ids = [userA, userB].filter(Boolean);
    if (db && ids.length) {
      await db.query(
        'DELETE FROM public.financial_change_log WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.fixed_bill_occurrences WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.recurring_income_occurrences WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.transactions WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.fixed_bills WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.recurring_incomes WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.financial_months WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.budget_periods WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.budgets WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.income_sources WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.categories WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.accounts WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.profiles WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query('DELETE FROM public.app_users WHERE id=ANY($1::uuid[])', [
        ids,
      ]);
    }
    await app?.close();
  });

  it('creates, lists, snapshots, updates, generates idempotently and deactivates fixed bills', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/fixed-bills')
      .set(auth(tokenA))
      .send(createFixedBill({ estimatedAmountCents: 0 }))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/fixed-bills')
      .set(auth(tokenA))
      .send(createFixedBill({ categoryId: categoryB }))
      .expect(404);
    const bill = (
      await request(app.getHttpServer())
        .post('/api/v1/fixed-bills')
        .set(auth(tokenA))
        .send(createFixedBill())
        .expect(201)
    ).body;
    expect(bill).toMatchObject({
      name: 'Aluguel',
      estimatedAmountCents: 150000,
      expectedDay: 5,
      startsOn: testMonth,
      isActive: true,
    });
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/fixed-bills')
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).toContainEqual(expect.objectContaining({ id: bill.id }));
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/fixed-bills')
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toHaveLength(0);
    await request(app.getHttpServer())
      .put(`/api/v1/fixed-bills/${bill.id}`)
      .set(auth(tokenB))
      .send(createFixedBill())
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/fixed-bills/${bill.id}/deactivate`)
      .set(auth(tokenB))
      .send({})
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/fixed-bills/${bill.id}`)
      .set(auth(tokenB))
      .send({})
      .expect(409);
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toHaveLength(0);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/fixed-bill-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: testMonth })
          .expect(200)
      ).body,
    ).toBe(1);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/fixed-bill-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: testMonth })
          .expect(200)
      ).body,
    ).toBe(0);
    const before = (
      await request(app.getHttpServer())
        .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body[0];
    expect(before).toMatchObject({
      fixedBillId: bill.id,
      reservedAmountCents: 150000,
      status: 'PENDING',
      nameSnapshot: 'Aluguel',
      categoryIdSnapshot: categoryA,
    });
    const updated = await request(app.getHttpServer())
      .put(`/api/v1/fixed-bills/${bill.id}`)
      .set(auth(tokenA))
      .send(
        createFixedBill({
          name: 'Aluguel atualizado',
          estimatedAmountCents: 170000,
          expectedDay: null,
        }),
      )
      .expect(200);
    expect(updated.body).toMatchObject({
      name: 'Aluguel atualizado',
      estimatedAmountCents: 170000,
      expectedDay: null,
    });
    const historical = (
      await request(app.getHttpServer())
        .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body[0];
    expect(historical).toMatchObject({
      reservedAmountCents: 150000,
      nameSnapshot: 'Aluguel',
    });
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/fixed-bill-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: monthAfter })
          .expect(200)
      ).body,
    ).toBe(1);
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/fixed-bill-occurrences?month=${monthAfter}`)
          .set(auth(tokenA))
          .expect(200)
      ).body[0],
    ).toMatchObject({
      reservedAmountCents: 170000,
      nameSnapshot: 'Aluguel atualizado',
    });
    await request(app.getHttpServer())
      .put(`/api/v1/fixed-bills/${bill.id}`)
      .set(auth(tokenA))
      .send(createFixedBill({ startsOn: period(-1) }))
      .expect(409);
    await request(app.getHttpServer())
      .delete(`/api/v1/fixed-bills/${bill.id}`)
      .set(auth(tokenA))
      .send({ reason: 'used' })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/fixed-bills/${bill.id}/deactivate`)
      .set(auth(tokenA))
      .send({ reason: 'paused' })
      .expect(204);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/fixed-bill-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: monthTwoAfter })
          .expect(200)
      ).body,
    ).toBe(0);
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).toHaveLength(1);
    const noDay = (
      await request(app.getHttpServer())
        .post('/api/v1/fixed-bills')
        .set(auth(tokenA))
        .send(createFixedBill({ name: 'Sem dia', expectedDay: null }))
        .expect(201)
    ).body;
    expect(noDay.expectedDay).toBeNull();
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/fixed-bill-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: testMonth })
          .expect(200)
      ).body,
    ).toBe(1);
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).toHaveLength(2);
  });

  it('pays fixed bill for actual amount and undo logically cancels the expense', async () => {
    const bill = (
      await request(app.getHttpServer())
        .post('/api/v1/fixed-bills')
        .set(auth(tokenA))
        .send(createFixedBill({ name: 'Internet' }))
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .post('/api/v1/fixed-bill-occurrences/generate')
      .set(auth(tokenA))
      .send({ month: testMonth })
      .expect(200);
    const occurrence = (
      await request(app.getHttpServer())
        .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.fixedBillId === bill.id);
    await request(app.getHttpServer())
      .post(`/api/v1/fixed-bill-occurrences/${occurrence.id}/payments`)
      .set(auth(tokenB))
      .send({
        amountCents: 148000,
        paymentDate: `${testMonth.slice(0, 7)}-05`,
        sourceAccountId: accountB,
        paymentMethod: 'PIX',
        isEssential: true,
      })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/fixed-bill-occurrences/${occurrence.id}/undo-payment`)
      .set(auth(tokenB))
      .send({})
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/fixed-bill-occurrences/${occurrence.id}/payments`)
      .set(auth(tokenA))
      .send({
        amountCents: 148000,
        paymentDate: `${testMonth.slice(0, 7)}-05`,
        sourceAccountId: accountA,
        paymentMethod: 'PIX',
        isEssential: true,
      })
      .expect(204);
    const paid = (
      await request(app.getHttpServer())
        .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.id === occurrence.id);
    expect(paid).toMatchObject({
      status: 'PAID',
      reservedAmountCents: 150000,
      actualAmountCents: 148000,
    });
    const expense = await db.query<{
      amount_cents: string;
      transaction_type: string;
      cancelled_at: Date | string | null;
      id: string;
    }>(
      `SELECT id,amount_cents,transaction_type,cancelled_at FROM public.transactions WHERE user_id=$1 AND id=$2`,
      [userA, paid.paymentTransactionId],
    );
    expect(expense.rows[0]).toMatchObject({
      amount_cents: '148000',
      transaction_type: 'EXPENSE',
      cancelled_at: null,
    });
    await request(app.getHttpServer())
      .post(`/api/v1/fixed-bill-occurrences/${occurrence.id}/undo-payment`)
      .set(auth(tokenA))
      .send({ reason: 'revisão' })
      .expect(204);
    const undone = (
      await request(app.getHttpServer())
        .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.id === occurrence.id);
    expect(undone).toMatchObject({
      status: 'PENDING',
      actualAmountCents: null,
      paymentTransactionId: null,
      paidAt: null,
    });
    const cancelled = await db.query<{ cancelled_at: Date | string | null }>(
      `SELECT cancelled_at FROM public.transactions WHERE user_id=$1 AND id=$2`,
      [userA, paid.paymentTransactionId],
    );
    expect(cancelled.rows[0].cancelled_at).not.toBeNull();
  });

  it('deletes an unused fixed bill only through the domain function', async () => {
    const bill = (
      await request(app.getHttpServer())
        .post('/api/v1/fixed-bills')
        .set(auth(tokenA))
        .send(createFixedBill({ name: 'Unused' }))
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .delete(`/api/v1/fixed-bills/${bill.id}`)
      .set(auth(tokenA))
      .expect(204);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/fixed-bills')
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).not.toContainEqual(expect.objectContaining({ id: bill.id }));
  });

  it('generates recurring incomes through a month, preserves snapshots and blocks changing materialized startsOn', async () => {
    const income = (
      await request(app.getHttpServer())
        .post('/api/v1/recurring-incomes')
        .set(auth(tokenA))
        .send(createIncome())
        .expect(201)
    ).body;
    expect(income).toMatchObject({
      name: 'Salário',
      amountCents: 500000,
      incomeSourceId: sourceA,
      destinationAccountId: accountA,
    });
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/recurring-incomes')
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).toContainEqual(expect.objectContaining({ id: income.id }));
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/recurring-incomes')
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toHaveLength(0);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/recurring-income-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: monthTwoAfter })
          .expect(200)
      ).body,
    ).toBe(3);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/recurring-income-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: monthTwoAfter })
          .expect(200)
      ).body,
    ).toBe(0);
    const old = (
      await request(app.getHttpServer())
        .get(`/api/v1/recurring-income-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.recurringIncomeId === income.id);
    expect(old).toMatchObject({
      expectedAmountCents: 500000,
      status: 'EXPECTED',
      nameSnapshot: 'Salário',
      incomeSource: { id: sourceA, name: 'Salário A' },
    });
    await request(app.getHttpServer())
      .put(`/api/v1/recurring-incomes/${income.id}`)
      .set(auth(tokenA))
      .send(
        createIncome({
          name: 'Salário atualizado',
          amountCents: 510000,
          startsOn: period(-1),
        }),
      )
      .expect(409);
    await request(app.getHttpServer())
      .put(`/api/v1/recurring-incomes/${income.id}`)
      .set(auth(tokenB))
      .send(createIncome())
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/recurring-incomes/${income.id}/deactivate`)
      .set(auth(tokenB))
      .send({})
      .expect(409);
    await request(app.getHttpServer())
      .delete(`/api/v1/recurring-incomes/${income.id}`)
      .set(auth(tokenB))
      .send({})
      .expect(409);
    const updated = await request(app.getHttpServer())
      .put(`/api/v1/recurring-incomes/${income.id}`)
      .set(auth(tokenA))
      .send(createIncome({ name: 'Salário atualizado', amountCents: 510000 }))
      .expect(200);
    expect(updated.body).toMatchObject({
      name: 'Salário atualizado',
      amountCents: 510000,
    });
    const oldAfterUpdate = (
      await request(app.getHttpServer())
        .get(`/api/v1/recurring-income-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.id === old.id);
    expect(oldAfterUpdate).toMatchObject({
      expectedAmountCents: 500000,
      nameSnapshot: 'Salário',
    });
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/recurring-income-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: monthThreeAfter })
          .expect(200)
      ).body,
    ).toBe(1);
    const future = (
      await request(app.getHttpServer())
        .get(`/api/v1/recurring-income-occurrences?month=${monthThreeAfter}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.recurringIncomeId === income.id);
    expect(future).toMatchObject({
      expectedAmountCents: 510000,
      nameSnapshot: 'Salário atualizado',
      status: 'EXPECTED',
    });
    await request(app.getHttpServer())
      .delete(`/api/v1/recurring-incomes/${income.id}`)
      .set(auth(tokenA))
      .send({})
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/recurring-incomes/${income.id}/deactivate`)
      .set(auth(tokenA))
      .send({})
      .expect(204);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/recurring-income-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: monthThreeAfter })
          .expect(200)
      ).body,
    ).toBe(0);
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/recurring-income-occurrences?month=${testMonth}`)
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).toContainEqual(expect.objectContaining({ id: old.id }));
  });

  it('keeps EXPECTED income unrealized, confirms a different received amount and undoes it logically', async () => {
    const input = createIncome({ expectedDay: null });
    const income = (
      await request(app.getHttpServer())
        .post('/api/v1/recurring-incomes')
        .set(auth(tokenA))
        .send(input)
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .post('/api/v1/recurring-income-occurrences/generate')
      .set(auth(tokenA))
      .send({ month: testMonth })
      .expect(200);
    const occurrence = (
      await request(app.getHttpServer())
        .get(`/api/v1/recurring-income-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.recurringIncomeId === income.id);
    expect(occurrence).toMatchObject({
      expectedAmountCents: 500000,
      expectedDate: testMonth,
      status: 'EXPECTED',
      receivedTransaction: null,
    });
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/recurring-income-occurrences/generate')
          .set(auth(tokenA))
          .send({ month: monthAfter })
          .expect(200)
      ).body,
    ).toBe(1);
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/recurring-income-occurrences?month=${monthAfter}`)
          .set(auth(tokenA))
          .expect(200)
      ).body.find((x: any) => x.recurringIncomeId === income.id),
    ).toMatchObject({ expectedDate: null, status: 'EXPECTED' });
    const before = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.transactions WHERE user_id=$1 AND transaction_type='INCOME' AND income_source_id=$2 AND cancelled_at IS NULL`,
      [userA, sourceA],
    );
    expect(Number(before.rows[0].count)).toBe(0);
    await request(app.getHttpServer())
      .post(`/api/v1/recurring-income-occurrences/${occurrence.id}/receipts`)
      .set(auth(tokenB))
      .send({
        amountCents: 490000,
        receivedDate: `${testMonth.slice(0, 7)}-06`,
        destinationAccountId: accountA,
      })
      .expect(409);
    const confirmation = await request(app.getHttpServer())
      .post(`/api/v1/recurring-income-occurrences/${occurrence.id}/receipts`)
      .set(auth(tokenA))
      .send({
        amountCents: 490000,
        receivedDate: `${testMonth.slice(0, 7)}-06`,
        destinationAccountId: accountA,
      })
      .expect(201);
    const tx = await db.query<{
      amount_cents: string;
      transaction_date: string;
      transaction_type: string;
      cancelled_at: Date | string | null;
    }>(
      `SELECT amount_cents,transaction_date,transaction_type,cancelled_at FROM public.transactions WHERE id=$1 AND user_id=$2`,
      [confirmation.body.transactionId, userA],
    );
    expect(tx.rows[0]).toMatchObject({
      amount_cents: '490000',
      transaction_date: `${testMonth.slice(0, 7)}-06`,
      transaction_type: 'INCOME',
      cancelled_at: null,
    });
    const received = (
      await request(app.getHttpServer())
        .get(`/api/v1/recurring-income-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.id === occurrence.id);
    expect(received).toMatchObject({
      expectedAmountCents: 500000,
      status: 'RECEIVED',
      receivedTransaction: {
        amountCents: 490000,
        transactionDate: `${testMonth.slice(0, 7)}-06`,
        destinationAccountId: accountA,
      },
    });
    await request(app.getHttpServer())
      .post(
        `/api/v1/recurring-income-occurrences/${occurrence.id}/undo-receipt`,
      )
      .set(auth(tokenB))
      .send({})
      .expect(409);
    await request(app.getHttpServer())
      .post(
        `/api/v1/recurring-income-occurrences/${occurrence.id}/undo-receipt`,
      )
      .set(auth(tokenA))
      .expect(204);
    const undone = (
      await request(app.getHttpServer())
        .get(`/api/v1/recurring-income-occurrences?month=${testMonth}`)
        .set(auth(tokenA))
        .expect(200)
    ).body.find((x: any) => x.id === occurrence.id);
    expect(undone).toMatchObject({
      expectedAmountCents: 500000,
      status: 'EXPECTED',
      receivedTransactionId: null,
      receivedAt: null,
      receivedTransaction: null,
    });
    const cancelled = await db.query<{ cancelled_at: Date | string | null }>(
      `SELECT cancelled_at FROM public.transactions WHERE id=$1 AND user_id=$2`,
      [confirmation.body.transactionId, userA],
    );
    expect(cancelled.rows[0].cancelled_at).not.toBeNull();
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/recurring-income-occurrences?month=${testMonth}`)
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toHaveLength(0);
  });

  it('deletes unused recurring incomes and rejects inactive or cross-user sources/accounts', async () => {
    const unused = (
      await request(app.getHttpServer())
        .post('/api/v1/recurring-incomes')
        .set(auth(tokenA))
        .send(createIncome({ name: 'Sem uso' }))
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .delete(`/api/v1/recurring-incomes/${unused.id}`)
      .set(auth(tokenA))
      .send({ reason: 'unused' })
      .expect(204);
    await request(app.getHttpServer())
      .post('/api/v1/recurring-incomes')
      .set(auth(tokenA))
      .send(createIncome({ incomeSourceId: sourceB }))
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/recurring-incomes')
      .set(auth(tokenA))
      .send(createIncome({ destinationAccountId: accountB }))
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/income-sources/${sourceA}/archive`)
      .set(auth(tokenA))
      .expect(204);
    await request(app.getHttpServer())
      .post('/api/v1/recurring-incomes')
      .set(auth(tokenA))
      .send(createIncome())
      .expect(404);
  });

  it('financial month bootstrap creates both occurrence types and later generation remains idempotent', async () => {
    const bill = (
      await request(app.getHttpServer())
        .post('/api/v1/fixed-bills')
        .set(auth(tokenB))
        .send(
          createFixedBill({ name: 'Bootstrap bill', categoryId: categoryB }),
        )
        .expect(201)
    ).body;
    const income = (
      await request(app.getHttpServer())
        .post('/api/v1/recurring-incomes')
        .set(auth(tokenB))
        .send(
          createIncome({
            name: 'Bootstrap income',
            incomeSourceId: sourceB,
            destinationAccountId: accountB,
          }),
        )
        .expect(201)
    ).body;
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/financial-months/bootstrap')
          .set(auth(tokenB))
          .send({ month: testMonth })
          .expect(200)
      ).body,
    ).toBe(1);
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/fixed-bill-occurrences?month=${testMonth}`)
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toContainEqual(
      expect.objectContaining({
        fixedBillId: bill.id,
        nameSnapshot: 'Bootstrap bill',
      }),
    );
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/recurring-income-occurrences?month=${testMonth}`)
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toContainEqual(
      expect.objectContaining({
        recurringIncomeId: income.id,
        nameSnapshot: 'Bootstrap income',
      }),
    );
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/fixed-bill-occurrences/generate')
          .set(auth(tokenB))
          .send({ month: testMonth })
          .expect(200)
      ).body,
    ).toBe(0);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/recurring-income-occurrences/generate')
          .set(auth(tokenB))
          .send({ month: testMonth })
          .expect(200)
      ).body,
    ).toBe(0);
    expect(
      (
        await request(app.getHttpServer())
          .post('/api/v1/financial-months/bootstrap')
          .set(auth(tokenB))
          .send({ month: testMonth })
          .expect(200)
      ).body,
    ).toBe(0);
  });

  it('documents the fixed bill and recurring income endpoints in OpenAPI', async () => {
    const spec = (
      await request(app.getHttpServer()).get('/api/docs-json').expect(200)
    ).body;
    expect(spec.paths).toHaveProperty('/api/v1/fixed-bills');
    expect(spec.paths).toHaveProperty(
      '/api/v1/fixed-bill-occurrences/{id}/payments',
    );
    expect(spec.paths).toHaveProperty('/api/v1/recurring-incomes');
    expect(spec.paths).toHaveProperty(
      '/api/v1/recurring-income-occurrences/{id}/receipts',
    );
  });
});

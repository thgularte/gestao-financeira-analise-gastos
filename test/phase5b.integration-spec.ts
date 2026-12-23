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

jest.setTimeout(60000);
describe('Finance API phase 5B (dashboard and change log)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let userA: string;
  let userB: string;
  let tokenA: string;
  let tokenB: string;
  let accountA: string;
  let secondaryAccountA: string;
  let investmentAccountA: string;
  let categoryA: string;
  let expenseId: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  // Keep the fixture ahead of the real SQL clock, including at year boundaries.
  const anchor = new Date();
  const period = (offset: number) =>
    new Date(
      Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + offset, 1),
    )
      .toISOString()
      .slice(0, 10);
  const month = period(2);
  const nextMonth = period(3);
  const today = month.slice(0, 7) + '-22';
  const purchaseDate = month.slice(0, 7) + '-15';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('aggregates dashboard facts, keeps projections read-only and scopes the change log', async () => {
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
    const signupA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase5b-a-${suffix}@example.test`, password })
      .expect(201);
    const signupB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase5b-b-${suffix}@example.test`, password })
      .expect(201);
    userA = signupA.body.user.id;
    userB = signupB.body.user.id;
    tokenA = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/sign-in')
        .send({ email: `phase5b-a-${suffix}@example.test`, password })
        .expect(200)
    ).body.accessToken;
    tokenB = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/sign-in')
        .send({ email: `phase5b-b-${suffix}@example.test`, password })
        .expect(200)
    ).body.accessToken;
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenA))
      .send({ name: 'Dashboard A' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenB))
      .send({ name: 'Dashboard B' })
      .expect(201);
    accountA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Checking principal',
          accountType: 'CHECKING',
          initialBalanceCents: 1_000_000,
          initialBalanceDate: month,
        })
        .expect(201)
    ).body.id;
    secondaryAccountA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Checking secundária',
          accountType: 'CHECKING',
          initialBalanceCents: 0,
          initialBalanceDate: month,
        })
        .expect(201)
    ).body.id;
    investmentAccountA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Conta investimento',
          accountType: 'INVESTMENT',
          initialBalanceCents: 300_000,
          initialBalanceDate: month,
        })
        .expect(201)
    ).body.id;
    categoryA = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenA))
        .send({ name: 'Essenciais fase 5B' })
        .expect(201)
    ).body.id;
    const sourceId = (
      await request(app.getHttpServer())
        .post('/api/v1/income-sources')
        .set(auth(tokenA))
        .send({ name: 'Salário fase 5B' })
        .expect(201)
    ).body.id;
    await request(app.getHttpServer())
      .post('/api/v1/transactions/incomes')
      .set(auth(tokenA))
      .send({
        transactionDate: today,
        description: 'Salário recebido',
        amountCents: 500_000,
        destinationAccountId: accountA,
        incomeSourceId: sourceId,
      })
      .expect(201);
    const expense = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send({
        transactionDate: today,
        description: 'Despesa essencial',
        amountCents: 7_000,
        categoryId: categoryA,
        isEssential: true,
        paymentMethod: 'PIX',
        sourceAccountId: accountA,
      })
      .expect(201);
    expenseId = expense.body.id;

    await request(app.getHttpServer())
      .post('/api/v1/transactions/transfers')
      .set(auth(tokenA))
      .send({
        transactionDate: today,
        description: 'Transferência neutra',
        amountCents: 10_000,
        sourceAccountId: accountA,
        destinationAccountId: secondaryAccountA,
      })
      .expect(201);
    const investmentId = (
      await request(app.getHttpServer())
        .post('/api/v1/investments')
        .set(auth(tokenA))
        .send({
          accountId: investmentAccountA,
          name: 'Patrimônio',
          description: null,
        })
        .expect(201)
    ).body.id;
    await request(app.getHttpServer())
      .post('/api/v1/investments/movements')
      .set(auth(tokenA))
      .send({
        transactionDate: today,
        description: 'Aporte neutro',
        amountCents: 50_000,
        sourceAccountId: accountA,
        destinationAccountId: investmentAccountA,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/investments/${investmentId}/valuations`)
      .set(auth(tokenA))
      .send({ valuationDate: today, observedBalanceCents: 350_000 })
      .expect(201);
    const loanId = (
      await request(app.getHttpServer())
        .post('/api/v1/loans')
        .set(auth(tokenA))
        .send({
          personName: 'Pessoa dashboard',
          description: 'Empréstimo neutro',
          originalAmountCents: 100_000,
          loanDate: today,
          sourceAccountId: accountA,
        })
        .expect(201)
    ).body.id;
    await request(app.getHttpServer())
      .post(`/api/v1/loans/${loanId}/repayments`)
      .set(auth(tokenA))
      .send({
        amountCents: 20_000,
        paymentDate: today,
        destinationAccountId: secondaryAccountA,
      })
      .expect(201);
    const debtId = (
      await request(app.getHttpServer())
        .post('/api/v1/debts')
        .set(auth(tokenA))
        .send({
          creditorName: 'Credor dashboard',
          description: 'Dívida neutra',
          originalAmountCents: 50_000,
          debtDate: today,
        })
        .expect(201)
    ).body.id;
    await request(app.getHttpServer())
      .post(`/api/v1/debts/${debtId}/payments`)
      .set(auth(tokenA))
      .send({
        amountCents: 2_000,
        paymentDate: today,
        sourceAccountId: accountA,
      })
      .expect(201);

    const cardId = (
      await request(app.getHttpServer())
        .post('/api/v1/cards')
        .set(auth(tokenA))
        .send({ name: 'Cartão dashboard', closingDay: 31, dueDay: 5 })
        .expect(201)
    ).body.id;
    const purchaseResponse = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardId}/purchases`)
      .set(auth(tokenA))
      .send({
        purchaseDate,
        description: 'Compra parcelada dashboard',
        totalAmountCents: 10_200,
        categoryId: categoryA,
        isEssential: false,
        installmentCount: 3,
        firstStatementMonth: month,
      });
    if (purchaseResponse.status !== 201)
      throw new Error(JSON.stringify(purchaseResponse.body));
    const statement = await db.query<{ statement_id: string }>(
      'SELECT statement_id FROM public.credit_installments WHERE user_id=$1 AND statement_month=$2 ORDER BY installment_number LIMIT 1',
      [userA, month],
    );
    await request(app.getHttpServer())
      .post(
        `/api/v1/card-statements/${statement.rows[0].statement_id}/payments`,
      )
      .set(auth(tokenA))
      .send({
        sourceAccountId: accountA,
        amountCents: 1_000,
        paymentDate: today,
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/budgets')
      .set(auth(tokenA))
      .send({
        name: 'Budget dashboard',
        categoryId: categoryA,
        monthlyAmountCents: 20_000,
        startsOn: month,
        isActive: true,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/budget-periods/generate')
      .set(auth(tokenA))
      .send({ month })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/budget-periods/generate')
      .set(auth(tokenA))
      .send({ month: nextMonth })
      .expect(200);
    const fixedBillId = (
      await request(app.getHttpServer())
        .post('/api/v1/fixed-bills')
        .set(auth(tokenA))
        .send({
          name: 'Aluguel dashboard',
          categoryId: categoryA,
          estimatedAmountCents: 150_000,
          expectedDay: 5,
          startsOn: month,
          isActive: true,
        })
        .expect(201)
    ).body.id;
    await request(app.getHttpServer())
      .post('/api/v1/fixed-bill-occurrences/generate')
      .set(auth(tokenA))
      .send({ month })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/fixed-bill-occurrences/generate')
      .set(auth(tokenA))
      .send({ month: nextMonth })
      .expect(200);
    const sourceId2 = sourceId;
    await request(app.getHttpServer())
      .post('/api/v1/recurring-incomes')
      .set(auth(tokenA))
      .send({
        name: 'Renda esperada',
        description: null,
        amountCents: 50_000,
        incomeSourceId: sourceId2,
        expectedDay: 10,
        destinationAccountId: accountA,
        startsOn: month,
        isActive: true,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/recurring-income-occurrences/generate')
      .set(auth(tokenA))
      .send({ month })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/recurring-income-occurrences/generate')
      .set(auth(tokenA))
      .send({ month: nextMonth })
      .expect(200);
    const reserveId = (
      await request(app.getHttpServer())
        .post('/api/v1/reserves')
        .set(auth(tokenA))
        .send({ name: 'Reserva dashboard' })
        .expect(201)
    ).body.id;
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserveId}/movements/add`)
      .set(auth(tokenA))
      .send({ amountCents: 25_000, movementDate: today })
      .expect(204);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserveId}/movements/release`)
      .set(auth(tokenA))
      .send({ amountCents: 5_000, movementDate: today })
      .expect(204);
    const beforeGet = await db.query<{
      transactions: string;
      recurring: string;
      fixed: string;
    }>(
      `SELECT (SELECT count(*) FROM public.transactions WHERE user_id=$1)::text transactions,
       (SELECT count(*) FROM public.recurring_income_occurrences WHERE user_id=$1)::text recurring,
       (SELECT count(*) FROM public.fixed_bill_occurrences WHERE user_id=$1)::text fixed`,
      [userA],
    );
    const summary = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/summary?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(summary.body).toMatchObject({
      monthStart: month,
      cashBalanceCents: 1_360_000,
      incomeCents: 500_000,
      expensesCents: 10_400,
      immediateExpensesCents: 7_000,
      cardInstallmentExpensesCents: 3_400,
      essentialExpenseCents: 7_000,
      nonEssentialExpenseCents: 3_400,
      essentialExpensePercent: 67.3,
      nonEssentialExpensePercent: 32.7,
      resultCents: 489_600,
      fixedBillCommitmentCents: 150_000,
      budgetCommitmentCents: 20_000,
      reserveCommitmentCents: 20_000,
      statementCommitmentCents: 2_400,
      totalCommittedCents: 192_400,
      availableBalanceCents: 1_167_600,
    });
    expect(summary.body.categorySpending).toEqual([
      expect.objectContaining({ categoryId: categoryA, amountCents: 10_400 }),
    ]);
    const neutralRows = await db.query<{
      transaction_type: string;
      count: number;
    }>(
      `SELECT transaction_type,count(*)::int AS count FROM public.transactions
       WHERE user_id=$1 AND transaction_type IN ('TRANSFER','CARD_PAYMENT','INVESTMENT_TRANSFER','LOAN_DISBURSEMENT','LOAN_REPAYMENT','DEBT_PAYMENT')
       GROUP BY transaction_type`,
      [userA],
    );
    expect(neutralRows.rows.map((row) => row.transaction_type).sort()).toEqual([
      'CARD_PAYMENT',
      'DEBT_PAYMENT',
      'INVESTMENT_TRANSFER',
      'LOAN_DISBURSEMENT',
      'LOAN_REPAYMENT',
      'TRANSFER',
    ]);
    expect(
      (
        await db.query(
          'SELECT movement_type FROM public.reserve_movements WHERE user_id=$1 ORDER BY movement_type',
          [userA],
        )
      ).rows
        .map((row) => row.movement_type)
        .sort(),
    ).toEqual(['ADD', 'RELEASE']);
    const commitments = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/commitments?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(commitments.body.totalCommittedCents).toBe(192_400);
    const categories = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/category-spending?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(
      categories.body.reduce(
        (sum: number, x: { amountCents: number }) => sum + x.amountCents,
        0,
      ),
    ).toBe(summary.body.expensesCents);
    const cardInstallments = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/card-installments?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(cardInstallments.body).toEqual({
      essentialCents: 0,
      nonEssentialCents: 3_400,
      totalCents: 3_400,
    });

    const projection = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/next-month?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    // Reconcile the projected competence with its persisted facts.
    const nextMonthProjectionFacts = await db.query<{
      expected_income_cents: string;
      fixed_bills_cents: string;
      budget_cents: string;
      income_count: number;
      fixed_bill_count: number;
      budget_count: number;
    }>(
      `SELECT
         (SELECT COALESCE(sum(expected_amount_cents),0)::text
          FROM public.recurring_income_occurrences
          WHERE user_id=$1 AND period_month=$2::date AND status='EXPECTED') AS expected_income_cents,
         (SELECT COALESCE(sum(reserved_amount_cents),0)::text
          FROM public.fixed_bill_occurrences
          WHERE user_id=$1 AND period_month=$2::date AND status='PENDING') AS fixed_bills_cents,
         (SELECT COALESCE(sum(reserved_amount_cents),0)::text
          FROM public.budget_periods
          WHERE user_id=$1 AND period_month=$2::date) AS budget_cents,
         (SELECT count(*)::int FROM public.recurring_income_occurrences
          WHERE user_id=$1 AND period_month=$2::date AND status='EXPECTED') AS income_count,
         (SELECT count(*)::int FROM public.fixed_bill_occurrences
          WHERE user_id=$1 AND period_month=$2::date AND status='PENDING') AS fixed_bill_count,
         (SELECT count(*)::int FROM public.budget_periods
          WHERE user_id=$1 AND period_month=$2::date) AS budget_count`,
      [userA, nextMonth],
    );
    expect(nextMonthProjectionFacts.rows[0]).toEqual({
      expected_income_cents: '50000',
      fixed_bills_cents: '150000',
      budget_cents: '20000',
      income_count: 1,
      fixed_bill_count: 1,
      budget_count: 1,
    });
    expect(projection.body).toEqual({
      periodMonth: nextMonth,
      expectedIncomeCents: 50_000,
      expectedFixedBillsCents: 150_000,
      budgetCents: 20_000,
      contractedInstallmentsCents: 3_400,
      projectedResultCents: -123_400,
    });
    const afterGet = await db.query<{
      transactions: string;
      recurring: string;
      fixed: string;
    }>(
      `SELECT (SELECT count(*) FROM public.transactions WHERE user_id=$1)::text transactions,
       (SELECT count(*) FROM public.recurring_income_occurrences WHERE user_id=$1)::text recurring,
       (SELECT count(*) FROM public.fixed_bill_occurrences WHERE user_id=$1)::text fixed`,
      [userA],
    );
    expect(afterGet.rows).toEqual(beforeGet.rows);

    const fixedOccurrence = await request(app.getHttpServer())
      .get(`/api/v1/fixed-bill-occurrences?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    await request(app.getHttpServer())
      .post(
        `/api/v1/fixed-bill-occurrences/${fixedOccurrence.body[0].id}/payments`,
      )
      .set(auth(tokenA))
      .send({
        amountCents: 148_000,
        paymentDate: today,
        sourceAccountId: accountA,
        paymentMethod: 'PIX',
        isEssential: true,
      })
      .expect(204);
    const afterFixedPayment = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/summary?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(afterFixedPayment.body.fixedBillCommitmentCents).toBe(0);
    expect(afterFixedPayment.body.immediateExpensesCents).toBe(155_000);
    expect(afterFixedPayment.body.cashBalanceCents).toBe(1_212_000);

    const expectedOccurrence = await request(app.getHttpServer())
      .get(`/api/v1/recurring-income-occurrences?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    const beforeReceiptIncome = afterFixedPayment.body.incomeCents as number;
    await request(app.getHttpServer())
      .post(
        `/api/v1/recurring-income-occurrences/${expectedOccurrence.body[0].id}/receipts`,
      )
      .set(auth(tokenA))
      .send({
        amountCents: 49_000,
        receivedDate: today,
        destinationAccountId: accountA,
      })
      .expect(201);
    const afterReceipt = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/summary?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(afterReceipt.body.incomeCents).toBe(beforeReceiptIncome + 49_000);
    expect(afterReceipt.body.cashBalanceCents).toBe(1_261_000);

    await request(app.getHttpServer())
      .put(`/api/v1/transactions/expenses/${expenseId}`)
      .set(auth(tokenA))
      .send({
        transactionDate: today,
        description: 'Despesa essencial corrigida',
        amountCents: 7_000,
        categoryId: categoryA,
        isEssential: true,
        paymentMethod: 'PIX',
        sourceAccountId: accountA,
        reason: 'ajuste de auditoria',
      })
      .expect(200);
    const log = await request(app.getHttpServer())
      .get(
        `/api/v1/financial-change-log?entityType=EXPENSE&entityId=${expenseId}&page=0&pageSize=1`,
      )
      .set(auth(tokenA))
      .expect(200);
    expect(log.body).toMatchObject({
      page: 0,
      pageSize: 1,
      total: expect.any(Number),
    });
    expect(log.body.entries[0]).toMatchObject({
      entityId: expenseId,
      action: 'UPDATE',
      reason: 'ajuste de auditoria',
    });
    expect(log.body.entries[0].beforeData).toBeTruthy();
    expect(log.body.entries[0].afterData).toBeTruthy();
    const secondLogPage = await request(app.getHttpServer())
      .get(
        `/api/v1/financial-change-log?entityType=EXPENSE&entityId=${expenseId}&page=1&pageSize=1`,
      )
      .set(auth(tokenA))
      .expect(200);
    expect(secondLogPage.body).toMatchObject({ page: 1, pageSize: 1 });
    expect(secondLogPage.body.entries).toHaveLength(1);
    expect(secondLogPage.body.entries[0]).toMatchObject({
      entityId: expenseId,
      action: 'CREATE',
      reason: null,
    });
    const otherUserLog = await request(app.getHttpServer())
      .get(`/api/v1/financial-change-log?entityId=${expenseId}`)
      .set(auth(tokenB))
      .expect(200);
    expect(otherUserLog.body.entries).toHaveLength(0);
    const summaryB = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/summary?month=${month}`)
      .set(auth(tokenB))
      .expect(200);
    expect(summaryB.body).toMatchObject({
      cashBalanceCents: 0,
      incomeCents: 0,
      expensesCents: 0,
      totalCommittedCents: 0,
    });
    expect(summaryB.body.categorySpending).toEqual([]);
    expect(summaryB.body.accounts).toEqual([]);
    const openApi = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    for (const path of [
      '/api/v1/dashboard/summary',
      '/api/v1/dashboard/commitments',
      '/api/v1/dashboard/category-spending',
      '/api/v1/dashboard/card-installments',
      '/api/v1/dashboard/next-month',
      '/api/v1/financial-change-log',
    ]) {
      expect(openApi.body.paths).toHaveProperty(path);
    }
    expect(fixedBillId).toBeTruthy();
  });

  afterAll(async () => {
    const ids = [userA, userB].filter(Boolean);
    if (db && ids.length) {
      await db.query(
        'DELETE FROM public.financial_change_log WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.card_statement_payments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.reserve_movements WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.investment_valuations WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.loan_repayments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.debt_payments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.budget_transaction_links WHERE user_id=ANY($1::uuid[])',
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
        'DELETE FROM public.loan_receivables WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query('DELETE FROM public.debts WHERE user_id=ANY($1::uuid[])', [
        ids,
      ]);
      await db.query(
        'DELETE FROM public.credit_installments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.transactions WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.card_statements WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.credit_purchases WHERE user_id=ANY($1::uuid[])',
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
        'DELETE FROM public.fixed_bills WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.recurring_incomes WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.reserves WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.investments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query('DELETE FROM public.cards WHERE user_id=ANY($1::uuid[])', [
        ids,
      ]);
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
});

/* eslint-disable
  @typescript-eslint/no-unsafe-assignment,
  @typescript-eslint/no-unsafe-member-access,
  @typescript-eslint/no-unsafe-call,
  @typescript-eslint/no-unsafe-argument
*/
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/common/database/database.service';
import { setupOpenApi } from '../src/openapi';

jest.setTimeout(30000);

describe('Finance API phase 2A (PostgreSQL transactions integration)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let tokenA: string;
  let tokenB: string;
  let userAId: string;
  let userBId: string;
  let accountA: string;
  let accountA2: string;
  let accountB: string;
  let categoryA: string;
  let categoryB: string;
  let incomeSourceA: string;
  let incomeSourceB: string;
  let budgetPeriodA: string;
  let reserveA: string;
  let expenseId: string;
  let budgetExpenseId: string;
  let correctedBudgetExpenseId: string;
  let incomeId: string;
  let transferId: string;
  let accountAInitialBalanceCents = 0n;
  let accountA2InitialBalanceCents = 0n;
  let initialBalanceAfterIncomeCents = 0n;

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const emailA = `phase2a-a-${suffix}@example.test`;
  const emailB = `phase2a-b-${suffix}@example.test`;
  const password = 'Integration-Password-123';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const date = (day: number) => {
    const now = new Date();
    return `${now.toISOString().slice(0, 7)}-${String(day).padStart(2, '0')}`;
  };
  const period = `${date(1).slice(0, 7)}-01`;

  const expense = (overrides: Record<string, unknown> = {}) => ({
    transactionDate: date(21),
    description: 'Mercado da semana',
    amountCents: 12345,
    categoryId: categoryA,
    isEssential: true,
    paymentMethod: 'PIX',
    sourceAccountId: accountA,
    notes: null,
    budgetPeriodId: null,
    reserveUse: null,
    ...overrides,
  });
  const income = (overrides: Record<string, unknown> = {}) => ({
    transactionDate: date(20),
    description: 'Salário de novembro',
    amountCents: 500000,
    destinationAccountId: accountA,
    incomeSourceId: incomeSourceA,
    workProject: null,
    notes: null,
    ...overrides,
  });
  const transfer = (overrides: Record<string, unknown> = {}) => ({
    transactionDate: date(19),
    description: 'Entre minhas contas',
    amountCents: 10000,
    sourceAccountId: accountA,
    destinationAccountId: accountA2,
    ...overrides,
  });

  beforeAll(async () => {
    if (process.env.DATABASE_NAME !== 'db_finance_app_teste') {
      throw new Error(
        'Phase 2A integration tests require DATABASE_NAME=db_finance_app_teste.',
      );
    }
    const testingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = testingModule.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    setupOpenApi(app);
    await app.init();
    database = app.get(DatabaseService);
    const databaseIdentity = await database.query<{
      current_database: string;
    }>('SELECT current_database()');
    expect(databaseIdentity.rows[0].current_database).toBe(
      'db_finance_app_teste',
    );

    const signupA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: emailA, password })
      .expect(201);
    const signupB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: emailB, password })
      .expect(201);
    userAId = signupA.body.user.id;
    userBId = signupB.body.user.id;
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: emailA, password })
      .expect(200);
    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: emailB, password })
      .expect(200);
    tokenA = loginA.body.accessToken;
    tokenB = loginB.body.accessToken;

    accountA = (await createAccount(tokenA, 'Conta principal A', 'CHECKING'))
      .body.id;
    accountA2 = (await createAccount(tokenA, 'Conta destino A', 'DIGITAL')).body
      .id;
    accountB = (await createAccount(tokenB, 'Conta B', 'CASH')).body.id;
    accountAInitialBalanceCents = await accountBalanceCents(accountA);
    accountA2InitialBalanceCents = await accountBalanceCents(accountA2);
    const accountBBalance = await accountBalanceCents(accountB);
    expect(accountBBalance).toBe(0n);
    categoryA = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenA))
        .send({ name: 'Categoria de despesa A' })
        .expect(201)
    ).body.id;
    categoryB = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenB))
        .send({ name: 'Categoria de despesa B' })
        .expect(201)
    ).body.id;
    incomeSourceA = (
      await request(app.getHttpServer())
        .post('/api/v1/income-sources')
        .set(auth(tokenA))
        .send({ name: 'Salário A' })
        .expect(201)
    ).body.id;
    incomeSourceB = (
      await request(app.getHttpServer())
        .post('/api/v1/income-sources')
        .set(auth(tokenB))
        .send({ name: 'Renda B' })
        .expect(201)
    ).body.id;

    const budget = await database.query<{ id: string }>(
      `INSERT INTO public.budgets
        (user_id, name, category_id, monthly_amount_cents, starts_on)
       VALUES ($1, 'Fixture budget', $2, 100000, $3::date) RETURNING id`,
      [userAId, categoryA, period],
    );
    const budgetPeriod = await database.query<{ id: string }>(
      `INSERT INTO public.budget_periods
        (user_id, budget_id, period_month, reserved_amount_cents)
       VALUES ($1, $2, $3::date, 50000) RETURNING id`,
      [userAId, budget.rows[0].id, period],
    );
    budgetPeriodA = budgetPeriod.rows[0].id;
    const reserve = await database.query<{ id: string }>(
      `INSERT INTO public.reserves (user_id, name, target_amount_cents)
       VALUES ($1, 'Fixture reserve', 50000) RETURNING id`,
      [userAId],
    );
    reserveA = reserve.rows[0].id;
    await database.query(
      `INSERT INTO public.reserve_movements
        (user_id, reserve_id, movement_type, amount_cents, movement_date)
       VALUES ($1, $2, 'ADD', 20000, $3::date)`,
      [userAId, reserveA, period],
    );
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (database && ids.length) {
      await database.query(
        'DELETE FROM public.financial_change_log WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.budget_transaction_links WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.reserve_movements WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.transactions WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.budget_periods WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.budgets WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.reserves WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.categories WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.income_sources WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.investments WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.accounts WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.app_users WHERE id = ANY($1::uuid[])',
        [ids],
      );
    }
    await app?.close();
  });

  async function captureAccountLedger(label: string) {
    const ledger = await database.query(
      `SELECT a.id AS account_id, a.initial_balance_cents::text,
              a.initial_balance_date::text, t.id AS transaction_id,
              t.transaction_type, t.amount_cents::text,
              t.transaction_date::text, t.source_account_id,
              t.destination_account_id, t.cancelled_at
         FROM public.accounts a
         LEFT JOIN public.transactions t
           ON t.user_id = a.user_id
          AND (t.source_account_id = a.id OR t.destination_account_id = a.id)
        WHERE a.user_id = $1 AND a.id = ANY($2::uuid[])
        ORDER BY a.id, t.transaction_date, t.created_at, t.id`,
      [userAId, [accountA, accountA2]],
    );
    console.log(`PHASE2A_LEDGER_${label}`, ledger.rows);
    return ledger.rows;
  }

  async function accountBalanceCents(accountId: string): Promise<bigint> {
    const result = await database.query<{
      initial_balance_cents: string;
      transaction_delta_cents: string;
    }>(
      `SELECT a.initial_balance_cents::text,
        COALESCE(SUM(CASE
          WHEN t.transaction_type IN ('INCOME', 'LOAN_REPAYMENT')
            AND t.destination_account_id = a.id THEN t.amount_cents
          WHEN t.transaction_type IN ('EXPENSE', 'CARD_PAYMENT', 'LOAN_DISBURSEMENT', 'DEBT_PAYMENT')
            AND t.source_account_id = a.id THEN -t.amount_cents
          WHEN t.transaction_type IN ('TRANSFER', 'INVESTMENT_TRANSFER')
            AND t.destination_account_id = a.id THEN t.amount_cents
          WHEN t.transaction_type IN ('TRANSFER', 'INVESTMENT_TRANSFER')
            AND t.source_account_id = a.id THEN -t.amount_cents
          ELSE 0
        END), 0)::text AS transaction_delta_cents
       FROM public.accounts a
       LEFT JOIN public.transactions t
         ON t.user_id = a.user_id
        AND t.cancelled_at IS NULL
        AND t.transaction_date >= a.initial_balance_date
        AND (t.source_account_id = a.id OR t.destination_account_id = a.id)
       WHERE a.id = $1 AND a.user_id = $2
       GROUP BY a.id, a.initial_balance_cents`,
      [accountId, accountId === accountB ? userBId : userAId],
    );
    expect(result.rows).toHaveLength(1);
    return (
      BigInt(result.rows[0].initial_balance_cents) +
      BigInt(result.rows[0].transaction_delta_cents)
    );
  }

  async function createAccount(
    token: string,
    name: string,
    accountType: string,
    initialBalanceDate = period,
    initialBalanceCents = 0,
  ) {
    return request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(token))
      .send({
        name,
        accountType,
        initialBalanceCents,
        initialBalanceDate,
      })
      .expect(201);
  }

  it('creates expense, lists active month rows and returns enriched history', async () => {
    const initialBalanceA = await accountBalanceCents(accountA);
    expect(initialBalanceA).toBe(accountAInitialBalanceCents);
    const created = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(expense())
      .expect(201);
    expenseId = created.body.id;
    expect(created.body).toMatchObject({
      transactionType: 'EXPENSE',
      amountCents: 12345,
      transactionDate: date(21),
      categoryId: categoryA,
      sourceAccountId: accountA,
    });
    const balanceAfterExpense = await accountBalanceCents(accountA);
    expect(balanceAfterExpense).toBe(accountAInitialBalanceCents - 12345n);

    const month = await request(app.getHttpServer())
      .get(`/api/v1/transactions?month=${period}`)
      .set(auth(tokenA))
      .expect(200);
    expect(month.body.map((row: { id: string }) => row.id)).toContain(
      expenseId,
    );

    const history = await request(app.getHttpServer())
      .get(`/api/v1/transactions/history?month=${period}&page=0&pageSize=20`)
      .set(auth(tokenA))
      .expect(200);
    expect(history.body.entries).toContainEqual(
      expect.objectContaining({
        transaction: expect.objectContaining({
          id: expenseId,
          amountCents: 12345,
        }),
        categoryName: 'Categoria de despesa A',
        sourceAccountName: 'Conta principal A',
        budgetPeriodId: null,
        reserveId: null,
        reserveUseAmountCents: null,
      }),
    );
    expect(history.body).toMatchObject({ page: 0, pageSize: 20 });
    const filteredHistory = await request(app.getHttpServer())
      .get(
        `/api/v1/transactions/history?month=${period}&searchTerm=Mercado&transactionType=EXPENSE&categoryId=${categoryA}&accountId=${accountA}&isEssential=true&paymentMethod=PIX&page=0&pageSize=5`,
      )
      .set(auth(tokenA))
      .expect(200);
    expect(filteredHistory.body.total).toBe(1);
    expect(filteredHistory.body.entries[0].transaction.id).toBe(expenseId);
    await request(app.getHttpServer())
      .get('/api/v1/transactions/all')
      .set(auth(tokenB))
      .expect(200)
      .expect([]);
  });

  it('passes budget and reserve inputs through the PostgreSQL expense function', async () => {
    const accountBalanceBefore = await accountBalanceCents(accountA);
    const created = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(
        expense({
          description: 'Despesa coberta por reserva',
          budgetPeriodId: budgetPeriodA,
          reserveUse: { reserveId: reserveA, reserveUseCents: 5000 },
        }),
      )
      .expect(201);
    budgetExpenseId = created.body.id;
    expect(await accountBalanceCents(accountA)).toBe(
      accountBalanceBefore - 12345n,
    );
    const history = await request(app.getHttpServer())
      .get(`/api/v1/transactions/history?month=${period}&searchTerm=coberta`)
      .set(auth(tokenA))
      .expect(200);
    expect(history.body.entries[0]).toMatchObject({
      transaction: { id: budgetExpenseId, amountCents: 12345 },
      budgetPeriodId: budgetPeriodA,
      reserveId: reserveA,
      reserveUseAmountCents: 5000,
    });
  });

  it('corrects an expense linked to a budget period and preserves link history', async () => {
    const balanceBefore = await accountBalanceCents(accountA);
    const created = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(
        expense({
          description: 'Despesa vinculada para correção',
          budgetPeriodId: budgetPeriodA,
        }),
      )
      .expect(201);
    correctedBudgetExpenseId = created.body.id;

    const before = await database.query<{
      id: string;
      cancelled_at: Date | null;
    }>(
      `SELECT id, cancelled_at FROM public.budget_transaction_links
       WHERE user_id = $1 AND transaction_id = $2`,
      [userAId, correctedBudgetExpenseId],
    );
    expect(before.rows).toHaveLength(1);
    expect(before.rows[0].cancelled_at).toBeNull();

    await request(app.getHttpServer())
      .put(`/api/v1/transactions/expenses/${correctedBudgetExpenseId}`)
      .set(auth(tokenA))
      .send(
        expense({
          description: 'Despesa vinculada corrigida',
          amountCents: 22345,
          budgetPeriodId: budgetPeriodA,
          reason: 'Correção de regressão',
        }),
      )
      .expect(200)
      .expect((res) => {
        expect(res.body.amountCents).toBe(22345);
        expect(res.body.description).toBe('Despesa vinculada corrigida');
      });

    const links = await database.query<{
      id: string;
      cancelled_at: Date | null;
    }>(
      `SELECT id, cancelled_at FROM public.budget_transaction_links
       WHERE user_id = $1 AND transaction_id = $2 ORDER BY created_at`,
      [userAId, correctedBudgetExpenseId],
    );
    expect(links.rows).toHaveLength(2);
    expect(links.rows[0].cancelled_at).not.toBeNull();
    expect(links.rows[1].cancelled_at).toBeNull();
    const correctedBudgetBalance = await accountBalanceCents(accountA);
    expect(correctedBudgetBalance).toBe(balanceBefore - 22345n);

    await expect(
      database.withUserTransaction(userAId, (client) =>
        client.query(
          `UPDATE public.transactions
           SET amount_cents = amount_cents + 1
           WHERE id = $1 AND user_id = $2`,
          [correctedBudgetExpenseId, userAId],
        ),
      ),
    ).rejects.toMatchObject({ code: '23514' });

    const unchanged = await database.query<{ amount_cents: string }>(
      `SELECT amount_cents::text FROM public.transactions
       WHERE id = $1 AND user_id = $2`,
      [correctedBudgetExpenseId, userAId],
    );
    expect(unchanged.rows[0].amount_cents).toBe('22345');

    const audit = await database.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.financial_change_log
       WHERE user_id = $1 AND entity_id = $2 AND action = 'UPDATE'`,
      [userAId, correctedBudgetExpenseId],
    );
    expect(Number(audit.rows[0].count)).toBe(1);
  });

  it('rejects invalid expense values and relations owned by another user', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(expense({ amountCents: 0 }))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(expense({ paymentMethod: 'CREDIT_CARD' }))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(expense({ categoryId: categoryB }))
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(expense({ sourceAccountId: accountB }))
      .expect(404);
  });

  it('creates income and transfer as distinct neutral transaction types', async () => {
    const incomeBalanceBefore = await accountBalanceCents(accountA);
    expect(incomeBalanceBefore).toBe(
      accountAInitialBalanceCents - 12345n * 3n - 10000n,
    );
    const createdIncome = await request(app.getHttpServer())
      .post('/api/v1/transactions/incomes')
      .set(auth(tokenA))
      .send(income())
      .expect(201);
    incomeId = createdIncome.body.id;
    const incomeBalanceAfter = await accountBalanceCents(accountA);
    expect(incomeBalanceAfter).toBe(incomeBalanceBefore + 500000n);
    initialBalanceAfterIncomeCents = incomeBalanceAfter;
    expect(createdIncome.body).toMatchObject({
      transactionType: 'INCOME',
      amountCents: 500000,
      destinationAccountId: accountA,
      incomeSourceId: incomeSourceA,
    });

    await request(app.getHttpServer())
      .post('/api/v1/transactions/incomes')
      .set(auth(tokenA))
      .send(income({ incomeSourceId: incomeSourceB }))
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/transactions/incomes')
      .set(auth(tokenA))
      .send(income({ destinationAccountId: accountB }))
      .expect(404);
    const transferSourceBefore = await accountBalanceCents(accountA);
    const transferDestinationBefore = await accountBalanceCents(accountA2);
    expect(transferSourceBefore).toBe(initialBalanceAfterIncomeCents);
    expect(transferDestinationBefore).toBe(accountA2InitialBalanceCents);
    const createdTransfer = await request(app.getHttpServer())
      .post('/api/v1/transactions/transfers')
      .set(auth(tokenA))
      .send(transfer())
      .expect(201);
    transferId = createdTransfer.body.id;
    expect(await accountBalanceCents(accountA)).toBe(
      transferSourceBefore - 10000n,
    );
    expect(await accountBalanceCents(accountA2)).toBe(
      transferDestinationBefore + 10000n,
    );
    initialBalanceAfterTransferCents = await accountBalanceCents(accountA);
    expect(createdTransfer.body).toMatchObject({
      transactionType: 'TRANSFER',
      amountCents: 10000,
      sourceAccountId: accountA,
      destinationAccountId: accountA2,
    });
    await request(app.getHttpServer())
      .post('/api/v1/transactions/transfers')
      .set(auth(tokenA))
      .send(transfer({ destinationAccountId: accountA }))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/transactions/transfers')
      .set(auth(tokenA))
      .send(transfer({ destinationAccountId: accountB }))
      .expect(404);

    const all = await request(app.getHttpServer())
      .get('/api/v1/transactions/all')
      .set(auth(tokenA))
      .expect(200);
    expect(
      all.body.map((row: { transactionType: string }) => row.transactionType),
    ).toEqual(expect.arrayContaining(['EXPENSE', 'INCOME', 'TRANSFER']));
    const history = await request(app.getHttpServer())
      .get(
        `/api/v1/transactions/history?month=${period}&transactionType=INCOME`,
      )
      .set(auth(tokenA))
      .expect(200);
    expect(history.body.entries[0].incomeSourceName).toBe('Salário A');
  });

  it('corrects all three kinds, audits changes and blocks cross-user mutations', async () => {
    const storedExpense = await database.query<{
      user_id: string;
      transaction_type: string;
      cancelled_at: Date | null;
    }>(
      `SELECT user_id, transaction_type, cancelled_at FROM public.transactions
       WHERE id = $1 AND user_id = $2`,
      [expenseId, userAId],
    );
    expect(storedExpense.rows).toHaveLength(1);
    expect(storedExpense.rows[0].transaction_type).toBe('EXPENSE');
    expect(storedExpense.rows[0].cancelled_at).toBeNull();
    await captureAccountLedger('BEFORE_EXPENSE_CORRECTION');
    const expenseBalanceBeforeCorrection = await accountBalanceCents(accountA);
    const expenseRowBeforeCorrection = await database.query<{
      amount_cents: string;
    }>(
      `SELECT amount_cents::text FROM public.transactions
       WHERE id = $1 AND user_id = $2 AND cancelled_at IS NULL`,
      [expenseId, userAId],
    );
    expect(expenseRowBeforeCorrection.rows).toHaveLength(1);
    expect(expenseBalanceBeforeCorrection).toBe(
      accountAInitialBalanceCents - 47035n + 500000n - 10000n,
    );
    const correctedExpense = expense({
      description: 'Mercado corrigido',
      amountCents: 22345,
      isEssential: false,
      reason: 'Valor ajustado',
    });
    await request(app.getHttpServer())
      .put(`/api/v1/transactions/expenses/${expenseId}`)
      .set(auth(tokenA))
      .send(correctedExpense)
      .expect((res) => {
        if (res.status !== 200) throw new Error(JSON.stringify(res.body));
        expect(res.body.amountCents).toBe(22345);
        expect(res.body.description).toBe('Mercado corrigido');
      });
    const expenseBalanceAfterCorrection = await accountBalanceCents(accountA);
    expect(expenseBalanceAfterCorrection).toBe(
      expenseBalanceBeforeCorrection - 10000n,
    );
    await captureAccountLedger('AFTER_EXPENSE_CORRECTION');
    const incomeBalanceBeforeCorrection = await accountBalanceCents(accountA);
    expect(incomeBalanceBeforeCorrection).toBe(
      accountAInitialBalanceCents - 57035n + 500000n - 10000n,
    );
    await request(app.getHttpServer())
      .put(`/api/v1/transactions/incomes/${incomeId}`)
      .set(auth(tokenA))
      .send(income({ amountCents: 510000, reason: 'Ajuste salarial' }))
      .expect(200)
      .expect((res) => expect(res.body.amountCents).toBe(510000));
    expect(await accountBalanceCents(accountA)).toBe(
      incomeBalanceBeforeCorrection + 10000n,
    );
    const transferSourceBeforeCorrection = await accountBalanceCents(accountA);
    const transferDestinationBeforeCorrection =
      await accountBalanceCents(accountA2);
    expect(transferSourceBeforeCorrection).toBe(
      incomeBalanceBeforeCorrection + 10000n,
    );
    expect(transferDestinationBeforeCorrection).toBe(
      accountA2InitialBalanceCents + 10000n,
    );
    await request(app.getHttpServer())
      .put(`/api/v1/transactions/transfers/${transferId}`)
      .set(auth(tokenA))
      .send(transfer({ amountCents: 11000, reason: 'Correção' }))
      .expect(200)
      .expect((res) => expect(res.body.amountCents).toBe(11000));
    expect(await accountBalanceCents(accountA)).toBe(
      transferSourceBeforeCorrection - 1000n,
    );
    const transferAfterCorrection = await database.query<{
      amount_cents: string;
      source_account_id: string;
      destination_account_id: string;
      cancelled_at: Date | null;
    }>(
      `SELECT amount_cents::text, source_account_id, destination_account_id, cancelled_at
       FROM public.transactions WHERE id = $1 AND user_id = $2`,
      [transferId, userAId],
    );
    expect(transferAfterCorrection.rows).toHaveLength(1);
    expect(transferAfterCorrection.rows[0]).toMatchObject({
      amount_cents: '11000',
      source_account_id: accountA,
      destination_account_id: accountA2,
      cancelled_at: null,
    });
    expect(await accountBalanceCents(accountA2)).toBe(
      transferDestinationBeforeCorrection + 1000n,
    );

    for (const [kind, id, input] of [
      ['expenses', expenseId, correctedExpense],
      ['incomes', incomeId, income()],
      ['transfers', transferId, transfer()],
    ] as const) {
      await request(app.getHttpServer())
        .put(`/api/v1/transactions/${kind}/${id}`)
        .set(auth(tokenB))
        .send(input)
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/transactions/${kind}/${id}/cancel`)
        .set(auth(tokenB))
        .send({ reason: 'Tentativa cruzada' })
        .expect(409);
    }

    const log = await database.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.financial_change_log
       WHERE user_id = $1 AND entity_id = ANY($2::uuid[]) AND action = 'UPDATE'`,
      [userAId, [expenseId, incomeId, transferId]],
    );
    expect(Number(log.rows[0].count)).toBe(3);
  });

  it('cancels logically, returns updated rows, retains history and excludes rows from active lists', async () => {
    await captureAccountLedger('BEFORE_CANCELLATION');
    const expenseBalanceBeforeCancellation =
      await accountBalanceCents(accountA);
    const transferDestinationBeforeCancellation =
      await accountBalanceCents(accountA2);
    expect(expenseBalanceBeforeCancellation).toBe(
      accountAInitialBalanceCents - 11000n - 57035n + 510000n,
    );
    expect(transferDestinationBeforeCancellation).toBe(
      accountA2InitialBalanceCents + 11000n,
    );
    for (const [kind, id] of [
      ['expenses', expenseId],
      ['expenses', budgetExpenseId],
      ['expenses', correctedBudgetExpenseId],
      ['incomes', incomeId],
      ['transfers', transferId],
    ] as const) {
      const cancelled = await request(app.getHttpServer())
        .post(`/api/v1/transactions/${kind}/${id}/cancel`)
        .set(auth(tokenA))
        .send({ reason: 'Lançado em duplicidade' })
        .expect(200);
      expect(cancelled.body.cancelledAt).toEqual(expect.any(String));
    }
    expect(await accountBalanceCents(accountA)).toBe(
      accountAInitialBalanceCents,
    );
    await captureAccountLedger('AFTER_CANCELLATION');
    expect(await accountBalanceCents(accountA2)).toBe(
      accountA2InitialBalanceCents,
    );

    const month = await request(app.getHttpServer())
      .get(`/api/v1/transactions?month=${period}`)
      .set(auth(tokenA))
      .expect(200);
    expect(month.body.map((row: { id: string }) => row.id)).not.toEqual(
      expect.arrayContaining([
        expenseId,
        budgetExpenseId,
        correctedBudgetExpenseId,
        incomeId,
        transferId,
      ]),
    );
    const history = await request(app.getHttpServer())
      .get(`/api/v1/transactions/history?month=${period}&page=0&pageSize=50`)
      .set(auth(tokenA))
      .expect(200);
    const historicalIds = history.body.entries.map(
      (entry: { transaction: { id: string } }) => entry.transaction.id,
    );
    expect(historicalIds).toEqual(
      expect.arrayContaining([
        expenseId,
        budgetExpenseId,
        incomeId,
        transferId,
      ]),
    );
    const cancelledRows = await database.query<{
      id: string;
      cancelled_at: Date;
    }>(
      `SELECT id, cancelled_at FROM public.transactions
       WHERE user_id = $1 AND id = ANY($2::uuid[])`,
      [
        userAId,
        [
          expenseId,
          budgetExpenseId,
          correctedBudgetExpenseId,
          incomeId,
          transferId,
        ],
      ],
    );
    expect(cancelledRows.rows).toHaveLength(5);
    expect(cancelledRows.rows.every((row) => row.cancelled_at !== null)).toBe(
      true,
    );
    const cancelLog = await database.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.financial_change_log
       WHERE user_id = $1 AND entity_id = ANY($2::uuid[]) AND action = 'CANCEL'`,
      [
        userAId,
        [
          expenseId,
          budgetExpenseId,
          correctedBudgetExpenseId,
          incomeId,
          transferId,
        ],
      ],
    );
    expect(Number(cancelLog.rows[0].count)).toBe(5);
  });

  it('includes same-day active movements in account and dashboard balances', async () => {
    const openingDate = period;
    const checking = (
      await createAccount(
        tokenA,
        'Same-day checking',
        'CHECKING',
        openingDate,
        100000,
      )
    ).body.id as string;
    const destination = (
      await createAccount(
        tokenA,
        'Same-day destination',
        'DIGITAL',
        openingDate,
        25000,
      )
    ).body.id as string;
    const investmentAccount = (
      await createAccount(
        tokenA,
        'Same-day investment account',
        'INVESTMENT',
        openingDate,
        40000,
      )
    ).body.id as string;
    const investment = await request(app.getHttpServer())
      .post('/api/v1/investments')
      .set(auth(tokenA))
      .send({
        accountId: investmentAccount,
        name: 'Same-day investment',
        description: null,
      })
      .expect(201);
    expect(investment.body.accountId).toBe(investmentAccount);

    const previousDate = new Date(`${openingDate}T00:00:00.000Z`);
    previousDate.setUTCDate(previousDate.getUTCDate() - 1);
    const beforeOpeningDate = previousDate.toISOString().slice(0, 10);
    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(
        expense({
          transactionDate: beforeOpeningDate,
          sourceAccountId: checking,
          amountCents: 5000,
          description: 'Before opening balance date',
        }),
      )
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/transactions/incomes')
      .set(auth(tokenA))
      .send(
        income({
          transactionDate: openingDate,
          destinationAccountId: checking,
          amountCents: 50000,
        }),
      )
      .expect(201);
    expect(await accountBalanceCents(checking)).toBe(150000n);

    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(
        expense({
          transactionDate: openingDate,
          sourceAccountId: checking,
          amountCents: 10000,
        }),
      )
      .expect(201);
    expect(await accountBalanceCents(checking)).toBe(140000n);

    await request(app.getHttpServer())
      .post('/api/v1/transactions/transfers')
      .set(auth(tokenA))
      .send(
        transfer({
          transactionDate: openingDate,
          sourceAccountId: checking,
          destinationAccountId: destination,
          amountCents: 20000,
        }),
      )
      .expect(201);
    expect(await accountBalanceCents(checking)).toBe(120000n);
    expect(await accountBalanceCents(destination)).toBe(45000n);

    const investmentMovement = await request(app.getHttpServer())
      .post('/api/v1/investments/movements')
      .set(auth(tokenA))
      .send({
        transactionDate: openingDate,
        description: 'Same-day investment transfer',
        amountCents: 15000,
        sourceAccountId: checking,
        destinationAccountId: investmentAccount,
      })
      .expect(201);
    expect(investmentMovement.body.transactionType).toBe('INVESTMENT_TRANSFER');
    expect(await accountBalanceCents(checking)).toBe(105000n);
    expect(await accountBalanceCents(investmentAccount)).toBe(55000n);

    const correctableExpense = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(
        expense({
          transactionDate: openingDate,
          sourceAccountId: checking,
          amountCents: 4000,
        }),
      )
      .expect(201);
    expect(await accountBalanceCents(checking)).toBe(101000n);
    await request(app.getHttpServer())
      .put(`/api/v1/transactions/expenses/${correctableExpense.body.id}`)
      .set(auth(tokenA))
      .send(
        expense({
          transactionDate: openingDate,
          sourceAccountId: checking,
          amountCents: 6000,
          reason: 'Same-day correction',
        }),
      )
      .expect(200);
    expect(await accountBalanceCents(checking)).toBe(99000n);
    await request(app.getHttpServer())
      .post(
        `/api/v1/transactions/expenses/${correctableExpense.body.id}/cancel`,
      )
      .set(auth(tokenA))
      .send({ reason: 'Same-day cancellation' })
      .expect(200);
    expect(await accountBalanceCents(checking)).toBe(105000n);

    const cancelledIncome = await request(app.getHttpServer())
      .post('/api/v1/transactions/incomes')
      .set(auth(tokenA))
      .send(
        income({
          transactionDate: openingDate,
          destinationAccountId: checking,
          amountCents: 7000,
        }),
      )
      .expect(201);
    expect(await accountBalanceCents(checking)).toBe(112000n);
    await request(app.getHttpServer())
      .post(`/api/v1/transactions/incomes/${cancelledIncome.body.id}/cancel`)
      .set(auth(tokenA))
      .send({ reason: 'Same-day income cancellation' })
      .expect(200);

    // This SQL ledger is independent of the dashboard's TypeScript calculation.
    const sqlBalances = await database.query<{
      id: string;
      balance_cents: string;
    }>(
      `SELECT a.id,
              (a.initial_balance_cents + COALESCE(sum(CASE
                WHEN t.transaction_type IN ('INCOME','LOAN_REPAYMENT')
                  AND t.destination_account_id=a.id THEN t.amount_cents
                WHEN t.transaction_type IN ('EXPENSE','CARD_PAYMENT','LOAN_DISBURSEMENT','DEBT_PAYMENT')
                  AND t.source_account_id=a.id THEN -t.amount_cents
                WHEN t.transaction_type IN ('TRANSFER','INVESTMENT_TRANSFER')
                  AND t.destination_account_id=a.id THEN t.amount_cents
                WHEN t.transaction_type IN ('TRANSFER','INVESTMENT_TRANSFER')
                  AND t.source_account_id=a.id THEN -t.amount_cents
                ELSE 0 END),0))::text AS balance_cents
         FROM public.accounts a
         LEFT JOIN public.transactions t
           ON t.user_id=a.user_id
          AND t.cancelled_at IS NULL
          AND t.transaction_date >= a.initial_balance_date
          AND (t.source_account_id=a.id OR t.destination_account_id=a.id)
         WHERE a.user_id=$1 AND a.id=ANY($2::uuid[])
         GROUP BY a.id,a.initial_balance_cents`,
      [userAId, [checking, destination, investmentAccount]],
    );
    const expectedSqlBalances = new Map(
      sqlBalances.rows.map((row) => [row.id, BigInt(row.balance_cents)]),
    );
    expect(expectedSqlBalances).toEqual(
      new Map([
        [checking, 105000n],
        [destination, 45000n],
        [investmentAccount, 55000n],
      ]),
    );

    const dashboard = await request(app.getHttpServer())
      .get(`/api/v1/dashboard/summary?month=${period}`)
      .set(auth(tokenA))
      .expect(200);
    for (const [id, balanceCents] of expectedSqlBalances) {
      expect(dashboard.body.accounts).toContainEqual(
        expect.objectContaining({ id, balanceCents: Number(balanceCents) }),
      );
    }
  });

  it('publishes phase 2A paths in OpenAPI', async () => {
    const openApi = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    for (const path of [
      '/api/v1/transactions',
      '/api/v1/transactions/all',
      '/api/v1/transactions/history',
      '/api/v1/transactions/expenses',
      '/api/v1/transactions/incomes',
      '/api/v1/transactions/transfers',
      '/api/v1/transactions/expenses/{id}',
      '/api/v1/transactions/expenses/{id}/cancel',
      '/api/v1/transactions/incomes/{id}',
      '/api/v1/transactions/incomes/{id}/cancel',
      '/api/v1/transactions/transfers/{id}',
      '/api/v1/transactions/transfers/{id}/cancel',
    ]) {
      expect(openApi.body.paths[path]).toBeDefined();
    }
    const expenseRequest =
      openApi.body.paths['/api/v1/transactions/expenses'].post.requestBody;
    expect(expenseRequest.content['application/json'].schema.$ref).toContain(
      'CreateExpenseDto',
    );
    expect(
      openApi.body.components.schemas.CreateExpenseDto.properties.amountCents,
    ).toBeDefined();
  });
});

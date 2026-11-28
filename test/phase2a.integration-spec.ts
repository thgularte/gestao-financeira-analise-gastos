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

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const emailA = `phase2a-a-${suffix}@example.test`;
  const emailB = `phase2a-b-${suffix}@example.test`;
  const password = 'Integration-Password-123';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const expense = (overrides: Record<string, unknown> = {}) => ({
    transactionDate: '2026-11-21',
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
    transactionDate: '2026-11-20',
    description: 'Salário de novembro',
    amountCents: 500000,
    destinationAccountId: accountA,
    incomeSourceId: incomeSourceA,
    workProject: null,
    notes: null,
    ...overrides,
  });
  const transfer = (overrides: Record<string, unknown> = {}) => ({
    transactionDate: '2026-11-19',
    description: 'Entre minhas contas',
    amountCents: 10000,
    sourceAccountId: accountA,
    destinationAccountId: accountA2,
    ...overrides,
  });

  beforeAll(async () => {
    const testingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = testingModule.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    setupOpenApi(app);
    await app.init();
    database = app.get(DatabaseService);
    await database.query('SELECT 1');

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
       VALUES ($1, 'Fixture budget', $2, 100000, '2026-11-01') RETURNING id`,
      [userAId, categoryA],
    );
    const period = await database.query<{ id: string }>(
      `INSERT INTO public.budget_periods
        (user_id, budget_id, period_month, reserved_amount_cents)
       VALUES ($1, $2, '2026-11-01', 50000) RETURNING id`,
      [userAId, budget.rows[0].id],
    );
    budgetPeriodA = period.rows[0].id;
    const reserve = await database.query<{ id: string }>(
      `INSERT INTO public.reserves (user_id, name, target_amount_cents)
       VALUES ($1, 'Fixture reserve', 50000) RETURNING id`,
      [userAId],
    );
    reserveA = reserve.rows[0].id;
    await database.query(
      `INSERT INTO public.reserve_movements
        (user_id, reserve_id, movement_type, amount_cents, movement_date)
       VALUES ($1, $2, 'ADD', 20000, '2026-11-01')`,
      [userAId, reserveA],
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

  async function createAccount(
    token: string,
    name: string,
    accountType: string,
  ) {
    return request(app.getHttpServer())
      .post('/api/v1/accounts')
      .set(auth(token))
      .send({
        name,
        accountType,
        initialBalanceCents: 0,
        initialBalanceDate: '2026-11-01',
      })
      .expect(201);
  }

  it('creates expense, lists active month rows and returns enriched history', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send(expense())
      .expect(201);
    expenseId = created.body.id;
    expect(created.body).toMatchObject({
      transactionType: 'EXPENSE',
      amountCents: 12345,
      transactionDate: '2026-11-21',
      categoryId: categoryA,
      sourceAccountId: accountA,
    });

    const month = await request(app.getHttpServer())
      .get('/api/v1/transactions?month=2026-11-01')
      .set(auth(tokenA))
      .expect(200);
    expect(month.body.map((row: { id: string }) => row.id)).toContain(
      expenseId,
    );

    const history = await request(app.getHttpServer())
      .get('/api/v1/transactions/history?month=2026-11-01&page=0&pageSize=20')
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
        `/api/v1/transactions/history?month=2026-11-01&searchTerm=Mercado&transactionType=EXPENSE&categoryId=${categoryA}&accountId=${accountA}&isEssential=true&paymentMethod=PIX&page=0&pageSize=5`,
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
    const history = await request(app.getHttpServer())
      .get('/api/v1/transactions/history?month=2026-11-01&searchTerm=coberta')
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
    const createdIncome = await request(app.getHttpServer())
      .post('/api/v1/transactions/incomes')
      .set(auth(tokenA))
      .send(income())
      .expect(201);
    incomeId = createdIncome.body.id;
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
    const createdTransfer = await request(app.getHttpServer())
      .post('/api/v1/transactions/transfers')
      .set(auth(tokenA))
      .send(transfer())
      .expect(201);
    transferId = createdTransfer.body.id;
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
        '/api/v1/transactions/history?month=2026-11-01&transactionType=INCOME',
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
    await request(app.getHttpServer())
      .put(`/api/v1/transactions/incomes/${incomeId}`)
      .set(auth(tokenA))
      .send(income({ amountCents: 510000, reason: 'Ajuste salarial' }))
      .expect(200)
      .expect((res) => expect(res.body.amountCents).toBe(510000));
    await request(app.getHttpServer())
      .put(`/api/v1/transactions/transfers/${transferId}`)
      .set(auth(tokenA))
      .send(transfer({ amountCents: 11000, reason: 'Correção' }))
      .expect(200)
      .expect((res) => expect(res.body.amountCents).toBe(11000));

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

    const month = await request(app.getHttpServer())
      .get('/api/v1/transactions?month=2026-11-01')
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
      .get('/api/v1/transactions/history?month=2026-11-01&page=0&pageSize=50')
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

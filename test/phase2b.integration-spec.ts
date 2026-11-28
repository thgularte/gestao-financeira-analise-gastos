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

describe('Finance API phase 2B (PostgreSQL budgets integration)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let tokenA: string;
  let tokenB: string;
  let userAId: string;
  let userBId: string;
  let categoryA: string;
  let categoryB: string;
  let accountA: string;
  let accountA2: string;
  let incomeSourceA: string;
  let budgetA: string;
  let budgetPeriodA: string;
  let expenseId: string;
  let fixedBillA: string;
  let recurringIncomeA: string;

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const month = '2026-11-01';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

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
      .send({ email: `phase2b-a-${suffix}@example.test`, password })
      .expect(201);
    const signupB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase2b-b-${suffix}@example.test`, password })
      .expect(201);
    userAId = signupA.body.user.id;
    userBId = signupB.body.user.id;
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: `phase2b-a-${suffix}@example.test`, password })
      .expect(200);
    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: `phase2b-b-${suffix}@example.test`, password })
      .expect(200);
    tokenA = loginA.body.accessToken;
    tokenB = loginB.body.accessToken;

    categoryA = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenA))
        .send({ name: 'Categoria budget A' })
        .expect(201)
    ).body.id;
    categoryB = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenB))
        .send({ name: 'Categoria budget B' })
        .expect(201)
    ).body.id;

    accountA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Conta budget A',
          accountType: 'CHECKING',
          initialBalanceCents: 0,
          initialBalanceDate: month,
        })
        .expect(201)
    ).body.id;
    accountA2 = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Conta budget A secundária',
          accountType: 'DIGITAL',
          initialBalanceCents: 0,
          initialBalanceDate: month,
        })
        .expect(201)
    ).body.id;
    incomeSourceA = (
      await request(app.getHttpServer())
        .post('/api/v1/income-sources')
        .set(auth(tokenA))
        .send({ name: 'Fonte budget A' })
        .expect(201)
    ).body.id;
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
        'DELETE FROM public.fixed_bill_occurrences WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.recurring_income_occurrences WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.financial_months WHERE user_id = ANY($1::uuid[])',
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
        'DELETE FROM public.fixed_bills WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.recurring_incomes WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.budgets WHERE user_id = ANY($1::uuid[])',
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
        'DELETE FROM public.categories WHERE user_id = ANY($1::uuid[])',
        [ids],
      );
      await database.query(
        'DELETE FROM public.app_users WHERE id = ANY($1::uuid[])',
        [ids],
      );
    }
    await app?.close();
  });

  it('creates budgets with safe cents and isolates lists by user', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/budgets')
      .set(auth(tokenA))
      .send({
        name: '  Mercado mensal  ',
        categoryId: categoryA,
        monthlyAmountCents: 20000,
        startsOn: month,
        endsOn: null,
        isActive: true,
      })
      .expect(201);
    budgetA = created.body.id;
    expect(created.body).toMatchObject({
      id: budgetA,
      userId: userAId,
      name: 'Mercado mensal',
      categoryId: categoryA,
      monthlyAmountCents: 20000,
      startsOn: month,
      endsOn: null,
      isActive: true,
    });

    const listA = await request(app.getHttpServer())
      .get('/api/v1/budgets')
      .set(auth(tokenA))
      .expect(200);
    expect(listA.body).toContainEqual(expect.objectContaining({ id: budgetA }));

    const listB = await request(app.getHttpServer())
      .get('/api/v1/budgets')
      .set(auth(tokenB))
      .expect(200);
    expect(listB.body).toEqual([]);

    await request(app.getHttpServer())
      .post('/api/v1/budgets')
      .set(auth(tokenA))
      .send({
        name: 'Categoria de outro usuário',
        categoryId: categoryB,
        monthlyAmountCents: 20000,
        startsOn: month,
        endsOn: null,
        isActive: true,
      })
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/budgets')
      .set(auth(tokenA))
      .send({
        name: 'User id não pode vir do cliente',
        categoryId: null,
        monthlyAmountCents: 20000,
        startsOn: month,
        endsOn: null,
        isActive: true,
        userId: userBId,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/budgets')
      .set(auth(tokenA))
      .send({
        name: 'Valor acima da faixa',
        categoryId: null,
        monthlyAmountCents: Number.MAX_SAFE_INTEGER + 1,
        startsOn: month,
        endsOn: null,
        isActive: true,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/budgets')
      .set(auth(tokenA))
      .send({
        name: 'Datas invertidas',
        categoryId: null,
        monthlyAmountCents: 20000,
        startsOn: month,
        endsOn: '2026-10-31',
        isActive: true,
      })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/budgets')
      .set(auth(tokenA))
      .send({
        name: 'Inválido',
        categoryId: null,
        monthlyAmountCents: 0,
        startsOn: '2026-02-30',
        endsOn: '2026-01-01',
        isActive: true,
        userId: userBId,
      })
      .expect(400);
  });

  it('generates idempotent monthly periods, choices and usage with isolation', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/budget-periods/generate')
      .set(auth(tokenA))
      .send({ month })
      .expect(200);
    expect(first.body).toBe(1);
    const repeated = await request(app.getHttpServer())
      .post('/api/v1/budget-periods/generate')
      .set(auth(tokenA))
      .send({ month })
      .expect(200);
    expect(repeated.body).toBe(0);

    const periods = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(periods.body).toHaveLength(1);
    expect(periods.body[0]).toMatchObject({
      userId: userAId,
      budgetId: budgetA,
      periodMonth: month,
      reservedAmountCents: 20000,
    });
    budgetPeriodA = periods.body[0].id;

    const usage = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/usage?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(usage.body).toEqual([
      { budgetPeriodId: budgetPeriodA, usedAmountCents: 0 },
    ]);
    const choices = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/choices?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(choices.body).toContainEqual(
      expect.objectContaining({
        id: budgetPeriodA,
        userId: userAId,
        budgetName: 'Mercado mensal',
        reservedAmountCents: 20000,
        usedAmountCents: 0,
        remainingAmountCents: 20000,
      }),
    );

    await request(app.getHttpServer())
      .get(`/api/v1/budget-periods?month=${month}`)
      .set(auth(tokenB))
      .expect(200)
      .expect([]);
    await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/usage?month=${month}`)
      .set(auth(tokenB))
      .expect(200)
      .expect([]);
    await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/choices?month=${month}`)
      .set(auth(tokenB))
      .expect(200)
      .expect([]);
    await request(app.getHttpServer())
      .post('/api/v1/budget-periods/generate')
      .set(auth(tokenB))
      .send({ month })
      .expect(200)
      .expect((res) => expect(res.body).toBe(0));
    await request(app.getHttpServer())
      .get('/api/v1/budget-periods?month=2026-11-15')
      .set(auth(tokenA))
      .expect(400);
  });

  it('reports 20000/7000/13000, then correction and logical cancellation update usage', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send({
        transactionDate: '2026-11-21',
        description: 'Despesa para consumo',
        amountCents: 7000,
        categoryId: categoryA,
        isEssential: true,
        paymentMethod: 'PIX',
        sourceAccountId: accountA,
        notes: null,
        budgetPeriodId: budgetPeriodA,
      })
      .expect(201);
    expenseId = created.body.id;

    const income = await request(app.getHttpServer())
      .post('/api/v1/transactions/incomes')
      .set(auth(tokenA))
      .send({
        transactionDate: '2026-11-20',
        description: 'Receita não consome budget',
        amountCents: 5000,
        destinationAccountId: accountA,
        incomeSourceId: incomeSourceA,
      })
      .expect(201);
    expect(income.body.transactionType).toBe('INCOME');
    const transfer = await request(app.getHttpServer())
      .post('/api/v1/transactions/transfers')
      .set(auth(tokenA))
      .send({
        transactionDate: '2026-11-19',
        description: 'Transferência não consome budget',
        amountCents: 3000,
        sourceAccountId: accountA,
        destinationAccountId: accountA2,
      })
      .expect(201);
    expect(transfer.body.transactionType).toBe('TRANSFER');

    const usageAfterCreate = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/usage?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(usageAfterCreate.body).toEqual([
      { budgetPeriodId: budgetPeriodA, usedAmountCents: 7000 },
    ]);
    const choicesAfterCreate = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/choices?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(choicesAfterCreate.body[0]).toMatchObject({
      reservedAmountCents: 20000,
      usedAmountCents: 7000,
      remainingAmountCents: 13000,
    });

    await request(app.getHttpServer())
      .put(`/api/v1/transactions/expenses/${expenseId}`)
      .set(auth(tokenA))
      .send({
        transactionDate: '2026-11-21',
        description: 'Despesa corrigida para consumo',
        amountCents: 9000,
        categoryId: categoryA,
        isEssential: true,
        paymentMethod: 'PIX',
        sourceAccountId: accountA,
        notes: null,
        budgetPeriodId: budgetPeriodA,
        reason: 'Ajuste para teste de budget',
      })
      .expect(200);
    const usageAfterCorrection = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/usage?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(usageAfterCorrection.body[0].usedAmountCents).toBe(9000);
    const choicesAfterCorrection = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/choices?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(choicesAfterCorrection.body[0]).toMatchObject({
      reservedAmountCents: 20000,
      usedAmountCents: 9000,
      remainingAmountCents: 11000,
    });

    await request(app.getHttpServer())
      .post(`/api/v1/transactions/expenses/${expenseId}/cancel`)
      .set(auth(tokenA))
      .send({ reason: 'Teste de cancelamento lógico' })
      .expect(200);
    const usageAfterCancel = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/usage?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(usageAfterCancel.body[0].usedAmountCents).toBe(0);
    const choicesAfterCancel = await request(app.getHttpServer())
      .get(`/api/v1/budget-periods/choices?month=${month}`)
      .set(auth(tokenA))
      .expect(200);
    expect(choicesAfterCancel.body[0]).toMatchObject({
      usedAmountCents: 0,
      remainingAmountCents: 20000,
    });
    const history = await database.query<{
      transaction_count: string;
      cancelled_link_count: string;
    }>(
      `SELECT
         (SELECT count(*) FROM public.transactions WHERE user_id = $1 AND id = $2)::text AS transaction_count,
         (SELECT count(*) FROM public.budget_transaction_links WHERE user_id = $1 AND transaction_id = $2 AND cancelled_at IS NOT NULL)::text AS cancelled_link_count`,
      [userAId, expenseId],
    );
    expect(history.rows[0]).toEqual({
      transaction_count: '1',
      cancelled_link_count: '2',
    });
  });

  it('bootstraps financial month side effects idempotently and per user', async () => {
    const fixed = await database.query<{ id: string }>(
      `INSERT INTO public.fixed_bills
         (user_id, name, category_id, estimated_amount_cents, expected_day, starts_on)
       VALUES ($1, 'Conta fixture bootstrap', $2, 15000, 5, $3::date)
       RETURNING id`,
      [userAId, categoryA, month],
    );
    fixedBillA = fixed.rows[0].id;
    const recurring = await database.query<{ id: string }>(
      `INSERT INTO public.recurring_incomes
         (user_id, name, amount_cents, expected_day, destination_account_id,
          starts_on, income_source_id)
       VALUES ($1, 'Receita fixture bootstrap', 50000, 5, $2, $3::date, $4)
       RETURNING id`,
      [userAId, accountA, month, incomeSourceA],
    );
    recurringIncomeA = recurring.rows[0].id;

    const initialized = await request(app.getHttpServer())
      .post('/api/v1/financial-months/bootstrap')
      .set(auth(tokenA))
      .send({ month })
      .expect(200);
    expect(initialized.body).toBe(1);
    const repeated = await request(app.getHttpServer())
      .post('/api/v1/financial-months/bootstrap')
      .set(auth(tokenA))
      .send({ month })
      .expect(200);
    expect(repeated.body).toBe(0);

    const effects = await database.query<{
      financial_month_count: string;
      fixed_occurrence_count: string;
      income_occurrence_count: string;
      budget_period_count: string;
    }>(
      `SELECT
         (SELECT count(*) FROM public.financial_months WHERE user_id = $1 AND period_month = $2::date)::text AS financial_month_count,
         (SELECT count(*) FROM public.fixed_bill_occurrences WHERE user_id = $1 AND fixed_bill_id = $3 AND period_month = $2::date)::text AS fixed_occurrence_count,
         (SELECT count(*) FROM public.recurring_income_occurrences WHERE user_id = $1 AND recurring_income_id = $4 AND period_month = $2::date)::text AS income_occurrence_count,
         (SELECT count(*) FROM public.budget_periods WHERE user_id = $1 AND budget_id = $5 AND period_month = $2::date)::text AS budget_period_count`,
      [userAId, month, fixedBillA, recurringIncomeA, budgetA],
    );
    expect(effects.rows[0]).toEqual({
      financial_month_count: '1',
      fixed_occurrence_count: '1',
      income_occurrence_count: '1',
      budget_period_count: '1',
    });

    await request(app.getHttpServer())
      .post('/api/v1/financial-months/bootstrap')
      .set(auth(tokenB))
      .send({ month })
      .expect(200)
      .expect((res) => expect(res.body).toBe(1));
    const userMonths = await database.query<{ user_id: string }>(
      `SELECT user_id FROM public.financial_months WHERE period_month = $1::date AND user_id = ANY($2::uuid[]) ORDER BY user_id`,
      [month, [userAId, userBId]],
    );
    expect(userMonths.rows.map((row) => row.user_id)).toEqual(
      [userAId, userBId].sort(),
    );

    await request(app.getHttpServer())
      .post('/api/v1/financial-months/bootstrap')
      .set(auth(tokenA))
      .send({ month: '2026-11-15' })
      .expect(400);
  });

  it('publishes budget and financial-month endpoints in OpenAPI', async () => {
    const openApi = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    for (const path of [
      '/api/v1/budgets',
      '/api/v1/budget-periods',
      '/api/v1/budget-periods/generate',
      '/api/v1/budget-periods/choices',
      '/api/v1/budget-periods/usage',
      '/api/v1/financial-months/bootstrap',
    ]) {
      expect(openApi.body.paths[path]).toBeDefined();
    }
  });
});

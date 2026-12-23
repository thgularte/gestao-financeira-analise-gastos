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
type StatementSummary = {
  id: string;
  totalAmountCents: number;
  paidAmountCents: number;
  installments: Record<string, unknown>[];
};

describe('Finance API phase 3 (PostgreSQL cards integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let tokenA: string;
  let tokenB: string;
  let userA: string;
  let userB: string;
  let categoryA: string;
  let categoryB: string;
  let cardA: string;
  let cardB: string;
  let accountA: string;
  let purchaseId: string;
  let cancelPurchaseId: string;
  let statementId: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const basePurchase = {
    purchaseDate: '2026-11-21',
    description: 'Fase 3 purchase',
    totalAmountCents: 100,
    categoryId: '',
    isEssential: false,
    installmentCount: 3,
    firstStatementMonth: '2026-12-01',
    notes: null,
  };

  beforeAll(async () => {
    if (process.env.DATABASE_NAME !== 'db_finance_app_teste') {
      throw new Error(
        'Phase 3 integration tests require DATABASE_NAME=db_finance_app_teste.',
      );
    }
    const m = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = m.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    setupOpenApi(app);
    await app.init();
    db = app.get(DatabaseService);
    await db.query('SELECT 1');
    const a = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase3-a-${suffix}@example.test`, password })
      .expect(201);
    const b = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase3-b-${suffix}@example.test`, password })
      .expect(201);
    userA = a.body.user.id;
    userB = b.body.user.id;
    const la = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: `phase3-a-${suffix}@example.test`, password })
      .expect(200);
    const lb = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in')
      .send({ email: `phase3-b-${suffix}@example.test`, password })
      .expect(200);
    tokenA = la.body.accessToken;
    tokenB = lb.body.accessToken;
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenA))
      .send({ name: 'Phase 3 A' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenB))
      .send({ name: 'Phase 3 B' })
      .expect(201);
    categoryA = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenA))
        .send({ name: 'Cartões A' })
        .expect(201)
    ).body.id;
    categoryB = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenB))
        .send({ name: 'Cartões B' })
        .expect(201)
    ).body.id;
    accountA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Pagamento cartão',
          accountType: 'CHECKING',
          initialBalanceCents: 0,
          initialBalanceDate: '2026-11-01',
        })
        .expect(201)
    ).body.id;
    cardA = (
      await request(app.getHttpServer())
        .post('/api/v1/cards')
        .set(auth(tokenA))
        .send({
          name: 'Cartão A',
          institutionName: 'Banco A',
          closingDay: 25,
          dueDay: 5,
          creditLimitCents: 500000,
        })
        .expect(201)
    ).body.id;
    cardB = (
      await request(app.getHttpServer())
        .post('/api/v1/cards')
        .set(auth(tokenB))
        .send({ name: 'Cartão B', closingDay: 25, dueDay: 5 })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    const ids = [userA, userB].filter(Boolean);
    if (db && ids.length) {
      await db.query(
        'DELETE FROM public.card_statement_payments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        "DELETE FROM public.transactions WHERE user_id=ANY($1::uuid[]) AND transaction_type='CARD_PAYMENT'",
        [ids],
      );
      await db.query(
        'DELETE FROM public.budget_transaction_links WHERE user_id=ANY($1::uuid[])',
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
        'DELETE FROM public.credit_installments WHERE user_id=ANY($1::uuid[])',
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
      await db.query('DELETE FROM public.cards WHERE user_id=ANY($1::uuid[])', [
        ids,
      ]);
      await db.query(
        'DELETE FROM public.financial_change_log WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.accounts WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.categories WHERE user_id=ANY($1::uuid[])',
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

  it('supports card listing, ownership, metadata update and archive lifecycle', async () => {
    const cardsA = (
      await request(app.getHttpServer())
        .get('/api/v1/cards?active=true')
        .set(auth(tokenA))
        .expect(200)
    ).body as { id: string }[];
    expect(cardsA.map((x) => x.id)).toContain(cardA);
    const cardsB = (
      await request(app.getHttpServer())
        .get('/api/v1/cards')
        .set(auth(tokenB))
        .expect(200)
    ).body as { id: string }[];
    expect(cardsB.map((x) => x.id)).not.toContain(cardA);
    await request(app.getHttpServer())
      .patch(`/api/v1/cards/${cardA}`)
      .set(auth(tokenB))
      .send({ name: 'Tomado' })
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/cards/${cardA}`)
      .set(auth(tokenA))
      .send({ name: 'Cartão atualizado', institutionName: null })
      .expect(200)
      .expect(({ body }: any) => expect(body.name).toBe('Cartão atualizado'));
    await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardA}/archive`)
      .set(auth(tokenA))
      .expect(204);
    await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardA}/reactivate`)
      .set(auth(tokenA))
      .expect(204);
  });

  it('creates canonical SQL-generated installments with exact cents and consecutive civil months', async () => {
    const input = { ...basePurchase, categoryId: categoryA };
    const result = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardA}/purchases`)
      .set(auth(tokenA))
      .send(input)
      .expect(201);
    purchaseId = result.body.id;
    const rows = await db.query<{
      installment_number: number;
      amount_cents: string;
      statement_month: string;
    }>(
      `SELECT i.installment_number,i.amount_cents,i.statement_month FROM public.credit_installments i WHERE i.user_id=$1 AND i.credit_purchase_id=$2 ORDER BY i.installment_number`,
      [userA, purchaseId],
    );
    expect(rows.rows.map((x) => Number(x.amount_cents))).toEqual([34, 33, 33]);
    expect(rows.rows.reduce((sum, x) => sum + Number(x.amount_cents), 0)).toBe(
      100,
    );
    expect(rows.rows.map((x) => x.statement_month)).toEqual([
      '2026-12-01',
      '2027-01-01',
      '2027-02-01',
    ]);
    const purchaseTransactions = await db.query(
      `SELECT id FROM public.transactions WHERE user_id=$1 AND description='Fase 3 purchase'`,
      [userA],
    );
    expect(purchaseTransactions.rowCount).toBe(0);
    statementId = (
      await db.query<{ statement_id: string }>(
        `SELECT statement_id FROM public.credit_installments WHERE user_id=$1 AND credit_purchase_id=$2 AND installment_number=1`,
        [userA, purchaseId],
      )
    ).rows[0].statement_id;
    const statement = (
      (
        await request(app.getHttpServer())
          .get('/api/v1/card-statements?today=2026-11-21')
          .set(auth(tokenA))
          .expect(200)
      ).body as StatementSummary[]
    ).find((x) => x.id === statementId);
    expect(statement.totalAmountCents).toBe(34);
    expect(statement.installments[0]).toMatchObject({
      purchaseId,
      categoryId: categoryA,
      amountCents: 34,
      installmentNumber: 1,
    });
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/cards/installments?statementMonth=2026-12-01')
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).toContainEqual({ statementMonth: '2026-12-01', amountCents: 34 });
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/card-statements?today=2026-11-21')
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toHaveLength(0);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/cards/installments?statementMonth=2026-12-01')
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toHaveLength(0);
  });

  it('rejects cross-user card/category references and invalid purchase amounts', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardB}/purchases`)
      .set(auth(tokenA))
      .send({ ...basePurchase, categoryId: categoryA })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardA}/purchases`)
      .set(auth(tokenA))
      .send({ ...basePurchase, categoryId: categoryB })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardA}/purchases`)
      .set(auth(tokenA))
      .send({ ...basePurchase, categoryId: categoryA, totalAmountCents: 0 })
      .expect(400);
  });

  it('imports only pending installments for an in-progress purchase at the original installment numbers', async () => {
    const r = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardA}/purchases/in-progress`)
      .set(auth(tokenA))
      .send({
        purchaseDate: '2026-08-01',
        description: 'Parcelamento em andamento',
        totalAmountCents: 100,
        categoryId: categoryA,
        isEssential: true,
        installmentCount: 4,
        paidInstallmentCount: 2,
        firstPendingStatementMonth: '2027-03-01',
        notes: null,
      })
      .expect(201);
    const rows = await db.query<{
      installment_number: number;
      amount_cents: string;
      statement_month: string;
    }>(
      `SELECT installment_number,amount_cents,statement_month FROM public.credit_installments WHERE user_id=$1 AND credit_purchase_id=$2 ORDER BY installment_number`,
      [userA, r.body.id],
    );
    expect(
      rows.rows.map((x) => [
        x.installment_number,
        Number(x.amount_cents),
        x.statement_month,
      ]),
    ).toEqual([
      [3, 25, '2027-03-01'],
      [4, 25, '2027-04-01'],
    ]);
    const p = await db.query<{
      tracking_start_installment: number;
      first_statement_month: string;
    }>(
      `SELECT tracking_start_installment,first_statement_month FROM public.credit_purchases WHERE id=$1 AND user_id=$2`,
      [r.body.id, userA],
    );
    expect(p.rows[0]).toMatchObject({
      tracking_start_installment: 3,
      first_statement_month: '2027-01-01',
    });
  });

  it('preserves credit purchase budget usage and removes it from usage after logical cancellation', async () => {
    const budget = (
      await request(app.getHttpServer())
        .post('/api/v1/budgets')
        .set(auth(tokenA))
        .send({
          name: 'Cartão de novembro',
          categoryId: categoryA,
          monthlyAmountCents: 1000,
          startsOn: '2026-11-01',
          endsOn: null,
          isActive: true,
        })
        .expect(201)
    ).body.id as string;
    await request(app.getHttpServer())
      .post('/api/v1/budget-periods/generate')
      .set(auth(tokenA))
      .send({ month: '2026-11-01' })
      .expect(200);
    const periods = (
      await request(app.getHttpServer())
        .get('/api/v1/budget-periods?month=2026-11-01')
        .set(auth(tokenA))
        .expect(200)
    ).body as { id: string; budgetId: string }[];
    const period = periods.find((x) => x.budgetId === budget)!;
    const purchase = (
      await request(app.getHttpServer())
        .post(`/api/v1/cards/${cardA}/purchases`)
        .set(auth(tokenA))
        .send({
          ...basePurchase,
          description: 'Compra vinculada ao orçamento',
          categoryId: categoryA,
          firstStatementMonth: '2027-07-01',
        })
        .expect(201)
    ).body.id as string;
    await db.withUserTransaction(userA, async (client) => {
      await client.query(
        'SELECT public.link_credit_purchase_to_budget($1::uuid,$2::uuid)',
        [purchase, period.id],
      );
    });
    const usage = (
      await request(app.getHttpServer())
        .get('/api/v1/budget-periods/usage?month=2026-11-01')
        .set(auth(tokenA))
        .expect(200)
    ).body as { budgetPeriodId: string; usedAmountCents: number }[];
    expect(
      usage.find((x) => x.budgetPeriodId === period.id)?.usedAmountCents,
    ).toBe(100);
    await request(app.getHttpServer())
      .put(`/api/v1/cards/purchases/${purchase}/structure`)
      .set(auth(tokenA))
      .send({
        cardId: cardA,
        purchaseDate: '2026-11-21',
        totalAmountCents: 120,
        installmentCount: 3,
        firstStatementMonth: '2027-07-01',
        trackingStartInstallment: 1,
      })
      .expect(409);
    await request(app.getHttpServer())
      .patch(`/api/v1/cards/purchases/${purchaseId}/details`)
      .set(auth(tokenB))
      .send({
        description: 'Alteração indevida',
        notes: null,
        categoryId: categoryB,
        isEssential: true,
      })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/cards/purchases/${purchase}/cancel`)
      .set(auth(tokenA))
      .send({})
      .expect(204);
    const afterCancel = (
      await request(app.getHttpServer())
        .get('/api/v1/budget-periods/usage?month=2026-11-01')
        .set(auth(tokenA))
        .expect(200)
    ).body as { budgetPeriodId: string; usedAmountCents: number }[];
    expect(
      afterCancel.find((x) => x.budgetPeriodId === period.id)?.usedAmountCents,
    ).toBe(0);
    const retainedBudgetLink = await db.query<{
      cancelled_at: Date | string | null;
      budget_period_id: string;
    }>(
      `SELECT cancelled_at,budget_period_id FROM public.budget_transaction_links WHERE user_id=$1 AND credit_purchase_id=$2`,
      [userA, purchase],
    );
    expect(retainedBudgetLink.rowCount).toBe(1);
    expect(retainedBudgetLink.rows[0]).toMatchObject({
      cancelled_at: null,
      budget_period_id: period.id,
    });
  });

  it('corrects purchase structure and details through separate RPCs, preserving change log', async () => {
    await request(app.getHttpServer())
      .put(`/api/v1/cards/purchases/${purchaseId}/structure`)
      .set(auth(tokenA))
      .send({
        cardId: cardA,
        purchaseDate: '2026-11-21',
        totalAmountCents: 120,
        installmentCount: 3,
        firstStatementMonth: '2026-12-01',
        trackingStartInstallment: 1,
        reason: 'Ajuste',
      })
      .expect(204);
    const rows = await db.query<{ amount_cents: string }>(
      `SELECT amount_cents FROM public.credit_installments WHERE user_id=$1 AND credit_purchase_id=$2 ORDER BY installment_number`,
      [userA, purchaseId],
    );
    expect(rows.rows.map((x) => Number(x.amount_cents))).toEqual([40, 40, 40]);
    await request(app.getHttpServer())
      .patch(`/api/v1/cards/purchases/${purchaseId}/details`)
      .set(auth(tokenA))
      .send({
        description: 'Notebook revisado',
        notes: 'nota',
        categoryId: categoryA,
        isEssential: true,
        reason: 'Descrição',
      })
      .expect(204);
    const purchase = await db.query<{
      description: string;
      notes: string;
      is_essential: boolean;
    }>(
      `SELECT description,notes,is_essential FROM public.credit_purchases WHERE user_id=$1 AND id=$2`,
      [userA, purchaseId],
    );
    expect(purchase.rows[0]).toMatchObject({
      description: 'Notebook revisado',
      notes: 'nota',
      is_essential: true,
    });
    const logs = await db.query<{ n: string }>(
      `SELECT count(*)::text n FROM public.financial_change_log WHERE user_id=$1 AND entity_type='CREDIT_PURCHASE' AND entity_id=$2`,
      [userA, purchaseId],
    );
    expect(Number(logs.rows[0].n)).toBeGreaterThanOrEqual(2);
    await request(app.getHttpServer())
      .put(`/api/v1/cards/purchases/${purchaseId}/structure`)
      .set(auth(tokenB))
      .send({
        cardId: cardB,
        purchaseDate: '2026-11-21',
        totalAmountCents: 120,
        installmentCount: 3,
        firstStatementMonth: '2026-12-01',
        trackingStartInstallment: 1,
      })
      .expect(409);
  });

  it('pays statement partially and fully without creating duplicate EXPENSE; overpayment is rejected', async () => {
    const purchase = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardA}/purchases`)
      .set(auth(tokenA))
      .send({
        ...basePurchase,
        description: 'Conta de pagamento',
        categoryId: categoryA,
        firstStatementMonth: '2027-06-01',
      })
      .expect(201);
    const st = (
      await db.query<{ id: string }>(
        `SELECT s.id FROM public.card_statements s JOIN public.credit_installments i ON i.user_id=s.user_id AND i.statement_id=s.id WHERE s.user_id=$1 AND i.credit_purchase_id=$2 AND i.installment_number=1`,
        [userA, purchase.body.id],
      )
    ).rows[0].id;
    const first = await request(app.getHttpServer())
      .post(`/api/v1/card-statements/${st}/payments`)
      .set(auth(tokenA))
      .send({
        sourceAccountId: accountA,
        amountCents: 20,
        paymentDate: '2026-11-21',
      })
      .expect(200);
    expect(first.body).toMatchObject({
      statementId: st,
      amountCents: 20,
      pendingAmountCents: 14,
      status: 'OPEN',
    });
    await request(app.getHttpServer())
      .post(`/api/v1/card-statements/${st}/payments`)
      .set(auth(tokenA))
      .send({
        sourceAccountId: accountA,
        amountCents: 14,
        paymentDate: '2026-11-21',
      })
      .expect(200)
      .expect(({ body }: any) => expect(body.pendingAmountCents).toBe(0));
    await request(app.getHttpServer())
      .post(`/api/v1/card-statements/${st}/payments`)
      .set(auth(tokenA))
      .send({
        sourceAccountId: accountA,
        amountCents: 1,
        paymentDate: '2026-11-21',
      })
      .expect(409);
    const purchaseB = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardB}/purchases`)
      .set(auth(tokenB))
      .send({
        ...basePurchase,
        description: 'Compra B',
        categoryId: categoryB,
        firstStatementMonth: '2027-09-01',
      })
      .expect(201);
    const statementB = (
      await db.query<{ id: string }>(
        `SELECT statement_id AS id FROM public.credit_installments WHERE user_id=$1 AND credit_purchase_id=$2 AND installment_number=1`,
        [userB, purchaseB.body.id],
      )
    ).rows[0].id;
    await request(app.getHttpServer())
      .post(`/api/v1/card-statements/${statementB}/payments`)
      .set(auth(tokenB))
      .send({
        sourceAccountId: accountA,
        amountCents: 1,
        paymentDate: '2026-11-21',
      })
      .expect(409);
    const tx = await db.query<{
      transaction_type: string;
      amount_cents: string;
    }>(
      `SELECT t.transaction_type,t.amount_cents FROM public.card_statement_payments p JOIN public.transactions t ON t.user_id=p.user_id AND t.id=p.transaction_id WHERE p.user_id=$1 AND p.statement_id=$2 ORDER BY p.created_at`,
      [userA, st],
    );
    expect(tx.rows.map((x) => x.transaction_type)).toEqual([
      'CARD_PAYMENT',
      'CARD_PAYMENT',
    ]);
    expect(tx.rows.map((x) => Number(x.amount_cents))).toEqual([20, 14]);
    const expenses = await db.query<{ n: string }>(
      `SELECT count(*)::text n FROM public.transactions WHERE user_id=$1 AND transaction_type='EXPENSE' AND description='Pagamento de fatura de cartão'`,
      [userA],
    );
    expect(expenses.rows[0].n).toBe('0');
    const duplicateExpense = await db.query(
      `SELECT id FROM public.transactions WHERE user_id=$1 AND transaction_type='EXPENSE' AND description='Conta de pagamento'`,
      [userA],
    );
    expect(duplicateExpense.rowCount).toBe(0);
    const statement = (
      (
        await request(app.getHttpServer())
          .get('/api/v1/card-statements?today=2026-11-21')
          .set(auth(tokenA))
          .expect(200)
      ).body as StatementSummary[]
    ).find((x) => x.id === st);
    expect(statement.paidAmountCents).toBe(34);
  });

  it('cancels purchases logically, removes operational installments, and preserves a complete schedule snapshot', async () => {
    const p = await request(app.getHttpServer())
      .post(`/api/v1/cards/${cardA}/purchases`)
      .set(auth(tokenA))
      .send({
        ...basePurchase,
        description: 'Compra a cancelar',
        categoryId: categoryA,
        firstStatementMonth: '2027-05-01',
      })
      .expect(201);
    cancelPurchaseId = p.body.id;
    await request(app.getHttpServer())
      .post(`/api/v1/cards/purchases/${cancelPurchaseId}/cancel`)
      .set(auth(tokenA))
      .send({ reason: 'Cancelada' })
      .expect(204);
    const row = await db.query<{
      cancelled_at: Date | string | null;
      total_amount_cents: string;
      card_id: string;
      category_id: string;
    }>(
      `SELECT cancelled_at,total_amount_cents,card_id,category_id FROM public.credit_purchases WHERE user_id=$1 AND id=$2`,
      [userA, cancelPurchaseId],
    );
    expect(row.rows[0].cancelled_at).not.toBeNull();
    expect(row.rows[0]).toMatchObject({
      total_amount_cents: '100',
      card_id: cardA,
      category_id: categoryA,
    });
    const activeInstallments = await db.query(
      `SELECT id FROM public.credit_installments WHERE user_id=$1 AND credit_purchase_id=$2`,
      [userA, cancelPurchaseId],
    );
    expect(activeInstallments.rowCount).toBe(0);
    const listed = await request(app.getHttpServer())
      .get('/api/v1/cards/purchases/cancelled')
      .set(auth(tokenA))
      .expect(200);
    expect(listed.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: cancelPurchaseId,
          description: 'Compra a cancelar',
        }),
      ]),
    );
    const audit = await db.query<{
      after_data: Record<string, unknown>;
      before_data: Record<string, unknown>;
      reason: string | null;
    }>(
      `SELECT before_data,after_data,reason FROM public.financial_change_log WHERE user_id=$1 AND entity_id=$2 AND action='CANCEL'`,
      [userA, cancelPurchaseId],
    );
    const before = audit.rows[0].before_data;
    const snapshotPurchase = before.purchase as Record<string, unknown>;
    const snapshotInstallments = before.installments as Record<
      string,
      unknown
    >[];
    expect(snapshotPurchase).toMatchObject({
      id: cancelPurchaseId,
      total_amount_cents: 100,
      card_id: cardA,
      category_id: categoryA,
    });
    expect(
      snapshotInstallments.map((i) => [
        i.installment_number,
        i.installment_count,
        i.amount_cents,
        String(i.statement_month).slice(0, 10),
        i.card_id,
      ]),
    ).toEqual([
      [1, 3, 34, '2027-05-01', cardA],
      [2, 3, 33, '2027-06-01', cardA],
      [3, 3, 33, '2027-07-01', cardA],
    ]);
    expect(audit.rows[0].after_data.installments).toEqual([]);
    expect(audit.rows[0].reason).toBe('Cancelada');
    const futureRows = await request(app.getHttpServer())
      .get('/api/v1/cards/installments?statementMonth=2027-05-01')
      .set(auth(tokenA))
      .expect(200);
    expect(futureRows.body).not.toContainEqual({
      statementMonth: '2027-05-01',
      amountCents: 34,
    });
    const statementRows = (
      await request(app.getHttpServer())
        .get('/api/v1/card-statements?today=2026-11-21')
        .set(auth(tokenA))
        .expect(200)
    ).body as StatementSummary[];
    const cancelledStatement = statementRows.find(
      (s) => s.cardId === cardA && s.statementMonth === '2027-05-01',
    );
    expect(cancelledStatement).toBeDefined();
    expect(cancelledStatement?.totalAmountCents).toBe(0);
    expect(cancelledStatement?.installments).not.toContainEqual(
      expect.objectContaining({ purchaseId: cancelPurchaseId }),
    );
    await request(app.getHttpServer())
      .post(`/api/v1/cards/purchases/${cancelPurchaseId}/cancel`)
      .set(auth(tokenB))
      .send({})
      .expect(409);
  });

  it('publishes card and statement operations in OpenAPI', async () => {
    const spec = (
      await request(app.getHttpServer()).get('/api/docs-json').expect(200)
    ).body;
    expect(spec.paths).toHaveProperty('/api/v1/cards/{cardId}/purchases');
    expect(spec.paths).toHaveProperty('/api/v1/card-statements/{id}/payments');
    expect(
      spec.paths['/api/v1/card-statements/{id}/payments'].post.requestBody,
    ).toBeDefined();
    expect(spec.paths['/api/v1/card-statements'].get.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'today', in: 'query' }),
      ]),
    );
    expect(
      spec.paths['/api/v1/cards/{cardId}/purchases'].post.requestBody,
    ).toBeDefined();
  });
});

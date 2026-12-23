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
describe('Finance API phase 4B (reserves and investments)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let tokenA: string;
  let tokenB: string;
  let userA: string;
  let userB: string;
  let checkingA: string;
  let checkingB: string;
  let investmentAccountA: string;
  let categoryA: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'Integration-Password-123';
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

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
    const signupA = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase4b-a-${suffix}@example.test`, password })
      .expect(201);
    const signupB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase4b-b-${suffix}@example.test`, password })
      .expect(201);
    userA = signupA.body.user.id;
    userB = signupB.body.user.id;
    tokenA = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/sign-in')
        .send({ email: `phase4b-a-${suffix}@example.test`, password })
        .expect(200)
    ).body.accessToken;
    tokenB = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/sign-in')
        .send({ email: `phase4b-b-${suffix}@example.test`, password })
        .expect(200)
    ).body.accessToken;
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenA))
      .send({ name: 'Phase 4B A' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/me/profile')
      .set(auth(tokenB))
      .send({ name: 'Phase 4B B' })
      .expect(201);
    categoryA = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set(auth(tokenA))
        .send({ name: 'Investimentos A' })
        .expect(201)
    ).body.id;
    checkingA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Corrente A',
          accountType: 'CHECKING',
          initialBalanceCents: 500000,
          initialBalanceDate: '2026-11-01',
        })
        .expect(201)
    ).body.id;
    investmentAccountA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Invest A',
          accountType: 'INVESTMENT',
          initialBalanceCents: 100000,
          initialBalanceDate: '2026-11-01',
        })
        .expect(201)
    ).body.id;
    checkingB = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenB))
        .send({
          name: 'Corrente B',
          accountType: 'CHECKING',
          initialBalanceCents: 0,
          initialBalanceDate: '2026-11-01',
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
        'DELETE FROM public.investment_valuations WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.reserve_movements WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.transactions WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.investments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.reserves WHERE user_id=ANY($1::uuid[])',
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

  it('covers the 250/187/63 reserve case without treating RELEASE as income', async () => {
    const reserve = (
      await request(app.getHttpServer())
        .post('/api/v1/reserves')
        .set(auth(tokenA))
        .send({
          name: 'Emergência',
          description: 'Meta',
          targetAmountCents: 50000,
        })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/add`)
      .set(auth(tokenA))
      .send({ amountCents: 25000, movementDate: '2026-11-01' })
      .expect(204);
    let listed = (
      await request(app.getHttpServer())
        .get('/api/v1/reserves?active=true')
        .set(auth(tokenA))
        .expect(200)
    ).body;
    expect(listed).toContainEqual(
      expect.objectContaining({ id: reserve.id, balanceCents: 25000 }),
    );
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/release`)
      .set(auth(tokenA))
      .send({ amountCents: 25001, movementDate: '2026-11-02' })
      .expect(409);
    await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send({
        transactionDate: '2026-11-02',
        description: 'Conta paga 187',
        amountCents: 18700,
        categoryId: categoryA,
        isEssential: true,
        paymentMethod: 'PIX',
        sourceAccountId: checkingA,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/release`)
      .set(auth(tokenA))
      .send({ amountCents: 6300, movementDate: '2026-11-02' })
      .expect(204);
    const movements = (
      await request(app.getHttpServer())
        .get(`/api/v1/reserves/${reserve.id}/movements`)
        .set(auth(tokenA))
        .expect(200)
    ).body as { movementType: string }[];
    expect(movements.map((m) => m.movementType).sort()).toEqual([
      'ADD',
      'RELEASE',
    ]);
    const tx = await db.query(
      `SELECT transaction_type,amount_cents FROM public.transactions WHERE user_id=$1 AND description='Conta paga 187'`,
      [userA],
    );
    expect(tx.rows).toEqual([
      { transaction_type: 'EXPENSE', amount_cents: '18700' },
    ]);
    listed = (
      await request(app.getHttpServer())
        .get('/api/v1/reserves')
        .set(auth(tokenA))
        .expect(200)
    ).body;
    expect(listed.find((r: any) => r.id === reserve.id).balanceCents).toBe(
      18700,
    );
  });

  it('records reserve USE only through the linked expense and keeps the expense total intact', async () => {
    const reserve = (
      await request(app.getHttpServer())
        .post('/api/v1/reserves')
        .set(auth(tokenA))
        .send({ name: 'Reserva do gasto', targetAmountCents: 25000 })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/add`)
      .set(auth(tokenA))
      .send({ amountCents: 25000, movementDate: '2026-11-01' })
      .expect(204);
    const expense = await request(app.getHttpServer())
      .post('/api/v1/transactions/expenses')
      .set(auth(tokenA))
      .send({
        transactionDate: '2026-11-04',
        description: 'Despesa coberta em parte',
        amountCents: 25000,
        categoryId: categoryA,
        isEssential: true,
        paymentMethod: 'PIX',
        sourceAccountId: checkingA,
        reserveUse: { reserveId: reserve.id, reserveUseCents: 6300 },
      })
      .expect(201);
    expect(expense.body.amountCents).toBe(25000);
    const list = (
      await request(app.getHttpServer())
        .get('/api/v1/reserves?active=true')
        .set(auth(tokenA))
        .expect(200)
    ).body;
    expect(list.find((r: any) => r.id === reserve.id).balanceCents).toBe(18700);
    const movement = await db.query(
      `SELECT movement_type,amount_cents,related_transaction_id FROM public.reserve_movements WHERE user_id=$1 AND reserve_id=$2`,
      [userA, reserve.id],
    );
    expect(movement.rows).toHaveLength(2);
    expect(
      movement.rows.find((m: any) => m.movement_type === 'USE'),
    ).toMatchObject({
      amount_cents: '6300',
      related_transaction_id: expense.body.id,
    });
    const types = await db.query(
      `SELECT transaction_type,count(*)::int AS count FROM public.transactions WHERE user_id=$1 AND description='Despesa coberta em parte' GROUP BY transaction_type`,
      [userA],
    );
    expect(types.rows).toEqual([{ transaction_type: 'EXPENSE', count: 1 }]);
  });

  it('preserves chronological replay on corrections and logical cancellation, and gates archive/delete', async () => {
    const reserve = (
      await request(app.getHttpServer())
        .post('/api/v1/reserves')
        .set(auth(tokenA))
        .send({ name: 'Replay' })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/add`)
      .set(auth(tokenA))
      .send({ amountCents: 10000, movementDate: '2026-11-01' })
      .expect(204);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/release`)
      .set(auth(tokenA))
      .send({ amountCents: 8000, movementDate: '2026-11-02' })
      .expect(204);
    const add = (
      await db.query<{ id: string }>(
        `SELECT id FROM public.reserve_movements WHERE user_id=$1 AND reserve_id=$2 AND movement_type='ADD'`,
        [userA, reserve.id],
      )
    ).rows[0].id;
    await request(app.getHttpServer())
      .patch(`/api/v1/reserves/movements/${String(add)}`)
      .set(auth(tokenA))
      .send({
        amountCents: 5000,
        movementDate: '2026-11-01',
        reason: 'replay must stay nonnegative',
      })
      .expect(422);
    await request(app.getHttpServer())
      .patch(`/api/v1/reserves/movements/${String(add)}`)
      .set(auth(tokenA))
      .send({
        amountCents: 11000,
        movementDate: '2026-11-01',
        notes: 'corrected add',
        reason: 'valid replay',
      })
      .expect(204);
    await request(app.getHttpServer())
      .post(
        `/api/v1/reserves/movements/${String((await db.query<{ id: string }>(`SELECT id FROM public.reserve_movements WHERE reserve_id=$1 AND movement_type='RELEASE'`, [reserve.id])).rows[0].id)}/cancel`,
      )
      .set(auth(tokenA))
      .send({ reason: 'revoke release' })
      .expect(204);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/reserves?active=true')
          .set(auth(tokenA))
          .expect(200)
      ).body.find((r: any) => r.id === reserve.id).balanceCents,
    ).toBe(11000);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/archive`)
      .set(auth(tokenA))
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/release`)
      .set(auth(tokenA))
      .send({ amountCents: 11000, movementDate: '2026-11-03' })
      .expect(204);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/archive`)
      .set(auth(tokenA))
      .expect(204);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/reactivate`)
      .set(auth(tokenA))
      .expect(204);
    await request(app.getHttpServer())
      .delete(`/api/v1/reserves/${reserve.id}`)
      .set(auth(tokenA))
      .expect(409);
    const unused = (
      await request(app.getHttpServer())
        .post('/api/v1/reserves')
        .set(auth(tokenA))
        .send({ name: 'Sem histórico' })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .delete(`/api/v1/reserves/${unused.id}`)
      .set(auth(tokenA))
      .expect(204);
  });

  it('requires an INVESTMENT account and valuations never create cash transactions', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/investments')
      .set(auth(tokenA))
      .send({ accountId: checkingA, name: 'Conta errada' })
      .expect(422);
    const investment = (
      await request(app.getHttpServer())
        .post('/api/v1/investments')
        .set(auth(tokenA))
        .send({
          accountId: investmentAccountA,
          name: 'Tesouro',
          description: 'Selic',
        })
        .expect(201)
    ).body;
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/investments?active=true')
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).toContainEqual(expect.objectContaining({ id: investment.id }));
    const before = await db.query<{
      id: string;
      initial_balance_cents: string | number;
      movement_delta: string | number;
    }>(
      `SELECT count(*)::int AS count FROM public.transactions WHERE user_id=$1`,
      [userA],
    );
    const valuation = (
      await request(app.getHttpServer())
        .post(`/api/v1/investments/${investment.id}/valuations`)
        .set(auth(tokenA))
        .send({
          valuationDate: '2026-11-20',
          observedBalanceCents: 123456,
          notes: 'snapshot',
        })
        .expect(201)
    ).body;
    expect(valuation.observedBalanceCents).toBe(123456);
    const after = await db.query(
      `SELECT count(*)::int AS count FROM public.transactions WHERE user_id=$1`,
      [userA],
    );
    expect(after.rows[0].count).toBe(before.rows[0].count);
    expect(
      (
        await request(app.getHttpServer())
          .get(`/api/v1/investments/${investment.id}/valuations`)
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).toHaveLength(1);
    await request(app.getHttpServer())
      .put(`/api/v1/investments/valuations/${valuation.id}`)
      .set(auth(tokenA))
      .send({
        valuationDate: '2026-11-21',
        observedBalanceCents: 130000,
        reason: 'valuation correction',
      })
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/api/v1/investments/valuations/${valuation.id}`)
      .set(auth(tokenA))
      .send({ reason: 'remove active valuation' })
      .expect(204);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/investments/valuations/active')
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).not.toContainEqual(expect.objectContaining({ id: valuation.id }));
    const cancelled = await db.query(
      `SELECT cancelled_at FROM public.investment_valuations WHERE id=$1 AND user_id=$2`,
      [valuation.id, userA],
    );
    expect(cancelled.rows[0].cancelled_at).not.toBeNull();
  });

  it('creates, corrects and cancels INVESTMENT_TRANSFER without classifying it as income or expense', async () => {
    const investment = (
      await request(app.getHttpServer())
        .post('/api/v1/investments')
        .set(auth(tokenA))
        .send({ accountId: investmentAccountA, name: 'Movimentos' })
        .expect(201)
    ).body;
    const result = await request(app.getHttpServer())
      .post('/api/v1/investments/movements')
      .set(auth(tokenA))
      .send({
        transactionDate: '2026-11-10',
        description: 'Aporte',
        amountCents: 100000,
        sourceAccountId: checkingA,
        destinationAccountId: investment.accountId,
      })
      .expect(201);
    expect(result.body.transactionType).toBe('INVESTMENT_TRANSFER');
    const before = await db.query(
      `SELECT a.id,a.initial_balance_cents,COALESCE(sum(CASE WHEN t.transaction_type IN ('TRANSFER','INVESTMENT_TRANSFER') AND t.destination_account_id=a.id THEN t.amount_cents WHEN t.transaction_type IN ('TRANSFER','INVESTMENT_TRANSFER') AND t.source_account_id=a.id THEN -t.amount_cents ELSE 0 END),0)::bigint AS movement_delta FROM public.accounts a LEFT JOIN public.transactions t ON t.user_id=a.user_id AND t.cancelled_at IS NULL AND (t.source_account_id=a.id OR t.destination_account_id=a.id) WHERE a.user_id=$1 AND a.id=ANY($2::uuid[]) GROUP BY a.id`,
      [userA, [checkingA, investment.accountId]],
    );
    expect(
      before.rows.find((r: any) => r.id === checkingA).movement_delta,
    ).toBe('-100000');
    expect(
      before.rows.find((r: any) => r.id === investment.accountId)
        .movement_delta,
    ).toBe('100000');
    const checkingBalance = before.rows.find((r: any) => r.id === checkingA);
    const investmentBalance = before.rows.find(
      (r: any) => r.id === investment.accountId,
    );
    expect(
      Number(
        BigInt(checkingBalance.initial_balance_cents) +
          BigInt(checkingBalance.movement_delta),
      ),
    ).toBe(400000);
    expect(
      Number(
        BigInt(investmentBalance.initial_balance_cents) +
          BigInt(investmentBalance.movement_delta),
      ),
    ).toBe(200000);
    await request(app.getHttpServer())
      .put(`/api/v1/investments/movements/${result.body.id}`)
      .set(auth(tokenA))
      .send({
        transactionDate: '2026-11-11',
        description: 'Aporte corrigido',
        amountCents: 110000,
        sourceAccountId: checkingA,
        destinationAccountId: investment.accountId,
        reason: 'correction',
      })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/investments/movements/${result.body.id}/cancel`)
      .set(auth(tokenA))
      .send({ reason: 'cancel' })
      .expect(204);
    const row = await db.query(
      `SELECT transaction_type,amount_cents,cancelled_at FROM public.transactions WHERE user_id=$1 AND id=$2`,
      [userA, result.body.id],
    );
    expect(row.rows[0]).toMatchObject({
      transaction_type: 'INVESTMENT_TRANSFER',
      amount_cents: '110000',
    });
    expect(row.rows[0].cancelled_at).not.toBeNull();
    const types = await db.query(
      `SELECT transaction_type FROM public.transactions WHERE user_id=$1 AND id=$2`,
      [userA, result.body.id],
    );
    expect(['INCOME', 'EXPENSE']).not.toContain(types.rows[0].transaction_type);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/investments/movements/active')
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).not.toContainEqual(expect.objectContaining({ id: result.body.id }));
    const afterCancel = await db.query<{
      id: string;
      initial_balance_cents: string | number;
      movement_delta: string | number;
    }>(
      `SELECT a.id,a.initial_balance_cents,COALESCE(sum(CASE WHEN t.transaction_type IN ('TRANSFER','INVESTMENT_TRANSFER') AND t.destination_account_id=a.id THEN t.amount_cents WHEN t.transaction_type IN ('TRANSFER','INVESTMENT_TRANSFER') AND t.source_account_id=a.id THEN -t.amount_cents ELSE 0 END),0)::bigint AS movement_delta FROM public.accounts a LEFT JOIN public.transactions t ON t.user_id=a.user_id AND t.cancelled_at IS NULL AND (t.source_account_id=a.id OR t.destination_account_id=a.id) WHERE a.user_id=$1 AND a.id=ANY($2::uuid[]) GROUP BY a.id`,
      [userA, [checkingA, investment.accountId]],
    );
    for (const account of afterCancel.rows) {
      const expected = account.id === checkingA ? 500000 : 100000;
      expect(
        Number(
          BigInt(account.initial_balance_cents) +
            BigInt(account.movement_delta),
        ),
      ).toBe(expected);
    }
    const audit = await db.query<{ action: string }>(
      `SELECT action FROM public.financial_change_log WHERE user_id=$1 AND entity_id=$2 ORDER BY created_at`,
      [userA, result.body.id],
    );
    expect(audit.rows.map((x) => x.action)).toEqual([
      'CREATE',
      'UPDATE',
      'CANCEL',
    ]);
  });

  it('isolates reserve and investment resources and prevents cross-user account use', async () => {
    const reserve = (
      await request(app.getHttpServer())
        .post('/api/v1/reserves')
        .set(auth(tokenA))
        .send({ name: 'Privada' })
        .expect(201)
    ).body;
    const investment = (
      await request(app.getHttpServer())
        .post('/api/v1/investments')
        .set(auth(tokenA))
        .send({ accountId: investmentAccountA, name: 'Privado' })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/add`)
      .set(auth(tokenA))
      .send({ amountCents: 100, movementDate: '2026-11-19' })
      .expect(204);
    const reserveMovement = (
      await request(app.getHttpServer())
        .get(`/api/v1/reserves/${reserve.id}/movements`)
        .set(auth(tokenA))
        .expect(200)
    ).body[0];
    const valuation = (
      await request(app.getHttpServer())
        .post(`/api/v1/investments/${investment.id}/valuations`)
        .set(auth(tokenA))
        .send({ valuationDate: '2026-11-20', observedBalanceCents: 100 })
        .expect(201)
    ).body;
    const movement = (
      await request(app.getHttpServer())
        .post('/api/v1/investments/movements')
        .set(auth(tokenA))
        .send({
          transactionDate: '2026-11-20',
          description: 'Aporte',
          amountCents: 10,
          sourceAccountId: checkingA,
          destinationAccountId: investmentAccountA,
        })
        .expect(201)
    ).body;
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/reserves')
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).not.toContainEqual(expect.objectContaining({ id: reserve.id }));
    await request(app.getHttpServer())
      .patch(`/api/v1/reserves/${reserve.id}`)
      .set(auth(tokenB))
      .send({ name: 'Tomada' })
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/archive`)
      .set(auth(tokenB))
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/reserves/${reserve.id}`)
      .set(auth(tokenB))
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/${reserve.id}/movements/add`)
      .set(auth(tokenB))
      .send({ amountCents: 100, movementDate: '2026-11-20' })
      .expect(409);
    await request(app.getHttpServer())
      .get(`/api/v1/reserves/${reserve.id}/movements`)
      .set(auth(tokenB))
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/reserves/movements/${reserveMovement.id}`)
      .set(auth(tokenB))
      .send({ amountCents: 100, movementDate: '2026-11-19' })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/reserves/movements/${reserveMovement.id}/cancel`)
      .set(auth(tokenB))
      .send({})
      .expect(409);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/investments')
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).not.toContainEqual(expect.objectContaining({ id: investment.id }));
    await request(app.getHttpServer())
      .patch(`/api/v1/investments/${investment.id}`)
      .set(auth(tokenB))
      .send({ name: 'Tomado' })
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/investments/${investment.id}`)
      .set(auth(tokenB))
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/investments/movements')
      .set(auth(tokenB))
      .send({
        transactionDate: '2026-11-20',
        description: 'Cross owner',
        amountCents: 10,
        sourceAccountId: checkingB,
        destinationAccountId: investmentAccountA,
      })
      .expect(409);
    await request(app.getHttpServer())
      .get(`/api/v1/investments/${investment.id}/valuations`)
      .set(auth(tokenB))
      .expect(404);
    await request(app.getHttpServer())
      .put(`/api/v1/investments/valuations/${valuation.id}`)
      .set(auth(tokenB))
      .send({ valuationDate: '2026-11-20', observedBalanceCents: 200 })
      .expect(409);
    await request(app.getHttpServer())
      .delete(`/api/v1/investments/valuations/${valuation.id}`)
      .set(auth(tokenB))
      .send({})
      .expect(409);
    await request(app.getHttpServer())
      .put(`/api/v1/investments/movements/${movement.id}`)
      .set(auth(tokenB))
      .send({
        transactionDate: '2026-11-20',
        description: 'Take',
        amountCents: 10,
        sourceAccountId: checkingA,
        destinationAccountId: investmentAccountA,
      })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/investments/movements/${movement.id}/cancel`)
      .set(auth(tokenB))
      .send({})
      .expect(409);
  });

  it('updates reserve and investment metadata and deletes an unused investment only', async () => {
    const reserve = (
      await request(app.getHttpServer())
        .post('/api/v1/reserves')
        .set(auth(tokenA))
        .send({ name: 'Antes', description: null, targetAmountCents: null })
        .expect(201)
    ).body;
    const updatedReserve = await request(app.getHttpServer())
      .patch(`/api/v1/reserves/${reserve.id}`)
      .set(auth(tokenA))
      .send({
        name: 'Depois',
        description: 'metadados',
        targetAmountCents: 9000,
      })
      .expect(200);
    expect(updatedReserve.body).toMatchObject({
      name: 'Depois',
      targetAmountCents: 9000,
    });
    const emptyAccount = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Investimento vazio',
          accountType: 'INVESTMENT',
          initialBalanceCents: 0,
          initialBalanceDate: '2026-11-01',
        })
        .expect(201)
    ).body;
    const investment = (
      await request(app.getHttpServer())
        .post('/api/v1/investments')
        .set(auth(tokenA))
        .send({ accountId: emptyAccount.id, name: 'Antes' })
        .expect(201)
    ).body;
    const updatedInvestment = await request(app.getHttpServer())
      .patch(`/api/v1/investments/${investment.id}`)
      .set(auth(tokenA))
      .send({ name: 'Depois', description: 'metadados' })
      .expect(200);
    expect(updatedInvestment.body).toMatchObject({
      name: 'Depois',
      description: 'metadados',
    });
    await request(app.getHttpServer())
      .delete(`/api/v1/investments/${investment.id}`)
      .set(auth(tokenA))
      .expect(204);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/investments')
          .set(auth(tokenA))
          .expect(200)
      ).body,
    ).not.toContainEqual(expect.objectContaining({ id: investment.id }));
  });

  it('documents reserve and investment endpoints in OpenAPI', async () => {
    const spec = (
      await request(app.getHttpServer()).get('/api/docs-json').expect(200)
    ).body;
    expect(spec.paths).toHaveProperty('/api/v1/reserves/{id}/movements/add');
    expect(spec.paths).toHaveProperty('/api/v1/investments/movements');
    expect(spec.paths).toHaveProperty('/api/v1/investments/{id}/valuations');
  });
});

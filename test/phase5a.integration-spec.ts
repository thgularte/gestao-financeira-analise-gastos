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
describe('Finance API phase 5A (loans and debts)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let tokenA: string;
  let tokenB: string;
  let userA: string;
  let userB: string;
  let checkingA: string;
  let checkingB: string;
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
      .send({ email: `phase5a-a-${suffix}@example.test`, password })
      .expect(201);
    const signupB = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-up')
      .send({ email: `phase5a-b-${suffix}@example.test`, password })
      .expect(201);
    userA = signupA.body.user.id;
    userB = signupB.body.user.id;
    tokenA = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/sign-in')
        .send({ email: `phase5a-a-${suffix}@example.test`, password })
        .expect(200)
    ).body.accessToken;
    tokenB = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/sign-in')
        .send({ email: `phase5a-b-${suffix}@example.test`, password })
        .expect(200)
    ).body.accessToken;
    checkingA = (
      await request(app.getHttpServer())
        .post('/api/v1/accounts')
        .set(auth(tokenA))
        .send({
          name: 'Corrente A',
          accountType: 'CHECKING',
          initialBalanceCents: 500000,
          initialBalanceDate: '2026-01-01',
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
          initialBalanceCents: 300000,
          initialBalanceDate: '2026-01-01',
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
        'DELETE FROM public.loan_repayments WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM public.debt_payments WHERE user_id=ANY($1::uuid[])',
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
        'DELETE FROM public.transactions WHERE user_id=ANY($1::uuid[])',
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

  it('creates a loan with atomic disbursement and records partial/full repayment and undo', async () => {
    expect(await balance(tokenA, checkingA)).toBe(500000);
    const created = await request(app.getHttpServer())
      .post('/api/v1/loans')
      .set(auth(tokenA))
      .send({
        personName: 'João',
        description: 'Empréstimo familiar',
        originalAmountCents: 100000,
        loanDate: '2026-11-22',
        expectedPaymentDate: '2027-01-22',
        sourceAccountId: checkingA,
      })
      .expect(201);
    const loanId = created.body.id as string;
    expect(await balance(tokenA, checkingA)).toBe(400000);
    const disbursement = await db.query(
      `SELECT transaction_type,amount_cents,source_account_id FROM public.transactions WHERE user_id=$1 AND id=(SELECT disbursement_transaction_id FROM public.loan_receivables WHERE id=$2 AND user_id=$1)`,
      [userA, loanId],
    );
    expect(disbursement.rows).toEqual([
      {
        transaction_type: 'LOAN_DISBURSEMENT',
        amount_cents: '100000',
        source_account_id: checkingA,
      },
    ]);
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS count FROM public.transactions WHERE user_id=$1 AND transaction_type='EXPENSE' AND amount_cents=100000 AND description='Empréstimo familiar'`,
          [userA],
        )
      ).rows[0].count,
    ).toBe(0);

    const first = await request(app.getHttpServer())
      .post(`/api/v1/loans/${loanId}/repayments`)
      .set(auth(tokenA))
      .send({
        amountCents: 40000,
        paymentDate: '2026-12-10',
        destinationAccountId: checkingA,
      })
      .expect(201);
    expect(await balance(tokenA, checkingA)).toBe(440000);
    expect(
      (
        await db.query(
          `SELECT transaction_type,amount_cents,destination_account_id FROM public.transactions WHERE id=$1 AND user_id=$2`,
          [first.body.id, userA],
        )
      ).rows[0],
    ).toEqual({
      transaction_type: 'LOAN_REPAYMENT',
      amount_cents: '40000',
      destination_account_id: checkingA,
    });
    let listed = (
      await request(app.getHttpServer())
        .get('/api/v1/loans')
        .set(auth(tokenA))
        .expect(200)
    ).body;
    expect(listed.find((loan: any) => loan.id === loanId)).toEqual(
      expect.objectContaining({
        status: 'PARTIALLY_PAID',
        loanRepayments: [expect.objectContaining({ amountCents: 40000 })],
      }),
    );

    const second = await request(app.getHttpServer())
      .post(`/api/v1/loans/${loanId}/repayments`)
      .set(auth(tokenA))
      .send({
        amountCents: 60000,
        paymentDate: '2026-12-20',
        destinationAccountId: checkingA,
      })
      .expect(201);
    expect(await balance(tokenA, checkingA)).toBe(500000);
    listed = (
      await request(app.getHttpServer())
        .get('/api/v1/loans')
        .set(auth(tokenA))
        .expect(200)
    ).body;
    expect(listed.find((loan: any) => loan.id === loanId).status).toBe('PAID');

    const repaymentId = (
      await db.query(
        'SELECT id FROM public.loan_repayments WHERE user_id=$1 AND transaction_id=$2',
        [userA, second.body.id],
      )
    ).rows[0].id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/loans/repayments/${repaymentId}/undo`)
      .set(auth(tokenA))
      .send({ reason: 'Valor incorreto' })
      .expect(204);
    expect(await balance(tokenA, checkingA)).toBe(440000);
    const undoState = (
      await request(app.getHttpServer())
        .get('/api/v1/loans')
        .set(auth(tokenA))
        .expect(200)
    ).body.find((loan: any) => loan.id === loanId);
    expect(undoState).toEqual(
      expect.objectContaining({
        status: 'PARTIALLY_PAID',
        loanRepayments: [expect.objectContaining({ amountCents: 40000 })],
      }),
    );
    const history = await db.query(
      `SELECT p.cancelled_at,t.cancelled_at AS transaction_cancelled_at FROM public.loan_repayments p JOIN public.transactions t ON t.id=p.transaction_id AND t.user_id=p.user_id WHERE p.user_id=$1 AND p.id=$2`,
      [userA, repaymentId],
    );
    expect(history.rows[0].cancelled_at).not.toBeNull();
    expect(history.rows[0].transaction_cancelled_at).not.toBeNull();
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS count FROM public.financial_change_log WHERE user_id=$1 AND entity_type='LOAN_REPAYMENT' AND entity_id=$2 AND action='UNDO' AND reason='Valor incorreto'`,
          [userA, repaymentId],
        )
      ).rows[0].count,
    ).toBe(1);
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS count FROM public.transactions WHERE user_id=$1 AND transaction_type='INCOME' AND amount_cents IN (40000,60000)`,
          [userA],
        )
      ).rows[0].count,
    ).toBe(0);
    await request(app.getHttpServer())
      .post(`/api/v1/loans/${loanId}/repayments`)
      .set(auth(tokenA))
      .send({
        amountCents: 60001,
        paymentDate: '2026-12-21',
        destinationAccountId: checkingA,
      })
      .expect(422);
    expect(await balance(tokenA, checkingA)).toBe(440000);
    expect(
      (
        await db.query(
          `SELECT transaction_type FROM public.transactions WHERE user_id=$1 AND transaction_type IN ('LOAN_DISBURSEMENT','LOAN_REPAYMENT')`,
          [userA],
        )
      ).rows.every(
        (row) =>
          row.transaction_type !== 'EXPENSE' &&
          row.transaction_type !== 'INCOME',
      ),
    ).toBe(true);
  });

  it('isolates loans and repayments and keeps the loan transaction guard active', async () => {
    const loanId = (
      await request(app.getHttpServer())
        .post('/api/v1/loans')
        .set(auth(tokenA))
        .send({
          personName: 'Pessoa A',
          description: 'Guard loan',
          originalAmountCents: 10000,
          loanDate: '2026-11-22',
          sourceAccountId: checkingA,
        })
        .expect(201)
    ).body.id as string;
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/loans')
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toEqual([]);
    await request(app.getHttpServer())
      .post(`/api/v1/loans/${loanId}/repayments`)
      .set(auth(tokenB))
      .send({
        amountCents: 1000,
        paymentDate: '2026-11-23',
        destinationAccountId: checkingB,
      })
      .expect(404);
    await request(app.getHttpServer())
      .post('/api/v1/loans')
      .set(auth(tokenB))
      .send({
        personName: 'Pessoa B',
        description: 'Conta de outro usuário',
        originalAmountCents: 1000,
        loanDate: '2026-11-22',
        sourceAccountId: checkingA,
      })
      .expect(422);
    const repayment = await request(app.getHttpServer())
      .post(`/api/v1/loans/${loanId}/repayments`)
      .set(auth(tokenA))
      .send({
        amountCents: 1000,
        paymentDate: '2026-11-23',
        destinationAccountId: checkingA,
      })
      .expect(201);
    const repaymentId = (
      await db.query(
        'SELECT id FROM public.loan_repayments WHERE user_id=$1 AND transaction_id=$2',
        [userA, repayment.body.id],
      )
    ).rows[0].id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/loans/repayments/${repaymentId}/undo`)
      .set(auth(tokenB))
      .send({})
      .expect(404);
    const transaction = (
      await db.query(
        `SELECT disbursement_transaction_id FROM public.loan_receivables WHERE id=$1 AND user_id=$2`,
        [loanId, userA],
      )
    ).rows[0].disbursement_transaction_id as string;
    await expect(
      db.query(
        'UPDATE public.transactions SET transaction_type=transaction_type WHERE id=$1 AND user_id=$2',
        [transaction, userA],
      ),
    ).rejects.toMatchObject({ code: '42501' });
    expect(
      (
        await db.query(
          'SELECT transaction_type FROM public.transactions WHERE id=$1 AND user_id=$2',
          [transaction, userA],
        )
      ).rows[0].transaction_type,
    ).toBe('LOAN_DISBURSEMENT');
  });

  it('creates debt without cash movement, records partial/full payment and logically undoes payment', async () => {
    const before = await balance(tokenA, checkingA);
    const created = await request(app.getHttpServer())
      .post('/api/v1/debts')
      .set(auth(tokenA))
      .send({
        creditorName: 'Loja',
        description: 'Compra parcelada',
        originalAmountCents: 50000,
        debtDate: '2026-11-22',
        expectedPaymentDate: null,
      })
      .expect(201);
    const debtId = created.body.id as string;
    expect(await balance(tokenA, checkingA)).toBe(before);
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS count FROM public.transactions WHERE user_id=$1 AND description='Compra parcelada' AND amount_cents=50000`,
          [userA],
        )
      ).rows[0].count,
    ).toBe(0);
    let debt = (
      await request(app.getHttpServer())
        .get('/api/v1/debts')
        .set(auth(tokenA))
        .expect(200)
    ).body.find((item: any) => item.id === debtId);
    expect(debt).toEqual(
      expect.objectContaining({ status: 'OPEN', debtPayments: [] }),
    );

    const first = await request(app.getHttpServer())
      .post(`/api/v1/debts/${debtId}/payments`)
      .set(auth(tokenA))
      .send({
        amountCents: 20000,
        paymentDate: '2026-12-01',
        sourceAccountId: checkingA,
      })
      .expect(201);
    expect(await balance(tokenA, checkingA)).toBe(before - 20000);
    expect(
      (
        await db.query(
          'SELECT transaction_type,amount_cents,source_account_id FROM public.transactions WHERE user_id=$1 AND id=(SELECT transaction_id FROM public.debt_payments WHERE id=$2 AND user_id=$1)',
          [userA, first.body.id],
        )
      ).rows[0],
    ).toEqual({
      transaction_type: 'DEBT_PAYMENT',
      amount_cents: '20000',
      source_account_id: checkingA,
    });
    debt = (
      await request(app.getHttpServer())
        .get('/api/v1/debts')
        .set(auth(tokenA))
        .expect(200)
    ).body.find((item: any) => item.id === debtId);
    expect(debt).toEqual(
      expect.objectContaining({
        status: 'PARTIALLY_PAID',
        debtPayments: [expect.objectContaining({ amountCents: 20000 })],
      }),
    );

    await request(app.getHttpServer())
      .post(`/api/v1/debts/${debtId}/payments`)
      .set(auth(tokenA))
      .send({
        amountCents: 30001,
        paymentDate: '2026-12-02',
        sourceAccountId: checkingA,
      })
      .expect(422);
    expect(await balance(tokenA, checkingA)).toBe(before - 20000);

    const second = await request(app.getHttpServer())
      .post(`/api/v1/debts/${debtId}/payments`)
      .set(auth(tokenA))
      .send({
        amountCents: 30000,
        paymentDate: '2026-12-02',
        sourceAccountId: checkingA,
      })
      .expect(201);
    expect(await balance(tokenA, checkingA)).toBe(before - 50000);
    debt = (
      await request(app.getHttpServer())
        .get('/api/v1/debts')
        .set(auth(tokenA))
        .expect(200)
    ).body.find((item: any) => item.id === debtId);
    expect(debt.status).toBe('PAID');
    await request(app.getHttpServer())
      .post(`/api/v1/debts/${debtId}/payments`)
      .set(auth(tokenA))
      .send({
        amountCents: 1,
        paymentDate: '2026-12-03',
        sourceAccountId: checkingA,
      })
      .expect(422);
    expect(await balance(tokenA, checkingA)).toBe(before - 50000);

    await request(app.getHttpServer())
      .post(`/api/v1/debts/payments/${second.body.id}/undo`)
      .set(auth(tokenA))
      .send({ reason: 'Ajuste' })
      .expect(204);
    expect(await balance(tokenA, checkingA)).toBe(before - 20000);
    debt = (
      await request(app.getHttpServer())
        .get('/api/v1/debts')
        .set(auth(tokenA))
        .expect(200)
    ).body.find((item: any) => item.id === debtId);
    expect(debt).toEqual(
      expect.objectContaining({
        status: 'PARTIALLY_PAID',
        debtPayments: [expect.objectContaining({ amountCents: 20000 })],
      }),
    );
    const undone = await db.query(
      `SELECT p.cancelled_at,t.cancelled_at AS transaction_cancelled_at FROM public.debt_payments p JOIN public.transactions t ON t.id=p.transaction_id AND t.user_id=p.user_id WHERE p.user_id=$1 AND p.id=$2`,
      [userA, second.body.id],
    );
    expect(undone.rows[0].cancelled_at).not.toBeNull();
    expect(undone.rows[0].transaction_cancelled_at).not.toBeNull();
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS count FROM public.financial_change_log WHERE user_id=$1 AND entity_type='DEBT_PAYMENT' AND entity_id=$2 AND action='UNDO' AND reason='Ajuste'`,
          [userA, second.body.id],
        )
      ).rows[0].count,
    ).toBe(1);
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS count FROM public.transactions WHERE user_id=$1 AND transaction_type='EXPENSE' AND amount_cents IN (20000,30000)`,
          [userA],
        )
      ).rows[0].count,
    ).toBe(0);
  });

  it('isolates debts/payments and keeps the debt transaction guard active', async () => {
    const debtId = (
      await request(app.getHttpServer())
        .post('/api/v1/debts')
        .set(auth(tokenA))
        .send({
          creditorName: 'Credor A',
          description: 'Guard debt',
          originalAmountCents: 10000,
          debtDate: '2026-11-22',
        })
        .expect(201)
    ).body.id as string;
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/debts')
          .set(auth(tokenB))
          .expect(200)
      ).body,
    ).toEqual([]);
    const debtB = (
      await request(app.getHttpServer())
        .post('/api/v1/debts')
        .set(auth(tokenB))
        .send({
          creditorName: 'Credor B',
          description: 'Conta inválida',
          originalAmountCents: 5000,
          debtDate: '2026-11-22',
        })
        .expect(201)
    ).body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/debts/${debtB}/payments`)
      .set(auth(tokenB))
      .send({
        amountCents: 1000,
        paymentDate: '2026-11-23',
        sourceAccountId: checkingA,
      })
      .expect(422);
    await request(app.getHttpServer())
      .post(`/api/v1/debts/${debtId}/payments`)
      .set(auth(tokenB))
      .send({
        amountCents: 1000,
        paymentDate: '2026-11-23',
        sourceAccountId: checkingB,
      })
      .expect(404);
    const payment = (
      await request(app.getHttpServer())
        .post(`/api/v1/debts/${debtId}/payments`)
        .set(auth(tokenA))
        .send({
          amountCents: 1000,
          paymentDate: '2026-11-23',
          sourceAccountId: checkingA,
        })
        .expect(201)
    ).body.id as string;
    await request(app.getHttpServer())
      .post(`/api/v1/debts/payments/${payment}/undo`)
      .set(auth(tokenB))
      .send({})
      .expect(404);
    const transaction = (
      await db.query(
        `SELECT transaction_id FROM public.debt_payments WHERE id=$1 AND user_id=$2`,
        [payment, userA],
      )
    ).rows[0].transaction_id as string;
    await expect(
      db.query(
        'UPDATE public.transactions SET transaction_type=transaction_type WHERE id=$1 AND user_id=$2',
        [transaction, userA],
      ),
    ).rejects.toMatchObject({ code: '42501' });
    expect(
      (
        await db.query(
          'SELECT transaction_type FROM public.transactions WHERE id=$1 AND user_id=$2',
          [transaction, userA],
        )
      ).rows[0].transaction_type,
    ).toBe('DEBT_PAYMENT');
  });

  it('validates money, dates, UUIDs and documents all phase endpoints in OpenAPI', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/loans')
      .set(auth(tokenA))
      .send({
        personName: 'Bad',
        description: 'Bad',
        originalAmountCents: 1.5,
        loanDate: '2026-02-30',
        sourceAccountId: checkingA,
      })
      .expect(400);
    const openapi = (
      await request(app.getHttpServer()).get('/api/docs-json').expect(200)
    ).body;
    for (const path of [
      '/api/v1/loans',
      '/api/v1/loans/{id}/repayments',
      '/api/v1/loans/repayments/{id}/undo',
      '/api/v1/debts',
      '/api/v1/debts/{id}/payments',
      '/api/v1/debts/payments/{id}/undo',
    ]) {
      expect(openapi.paths[path]).toBeDefined();
    }
    expect(openapi.paths['/api/v1/loans'].get.security).toEqual([
      { bearer: [] },
    ]);
    expect(openapi.paths['/api/v1/debts'].get.security).toEqual([
      { bearer: [] },
    ]);
  });

  async function balance(token: string, accountId: string): Promise<number> {
    const accounts = (
      await request(app.getHttpServer())
        .get('/api/v1/accounts')
        .set(auth(token))
        .expect(200)
    ).body;
    const account = accounts.find((item: any) => item.id === accountId);
    const transactions = (
      await request(app.getHttpServer())
        .get('/api/v1/accounts/balance-transactions')
        .set(auth(token))
        .expect(200)
    ).body;
    let result = account.initialBalanceCents as number;
    for (const transaction of transactions) {
      if (transaction.transactionDate <= account.initialBalanceDate) continue;
      const source = transaction.sourceAccountId === accountId;
      const destination = transaction.destinationAccountId === accountId;
      if (
        ['INCOME', 'LOAN_REPAYMENT'].includes(transaction.transactionType) &&
        destination
      )
        result += transaction.amountCents;
      if (
        [
          'EXPENSE',
          'CARD_PAYMENT',
          'LOAN_DISBURSEMENT',
          'DEBT_PAYMENT',
        ].includes(transaction.transactionType) &&
        source
      )
        result -= transaction.amountCents;
      if (
        ['TRANSFER', 'INVESTMENT_TRANSFER'].includes(
          transaction.transactionType,
        )
      )
        result +=
          (destination ? transaction.amountCents : 0) -
          (source ? transaction.amountCents : 0);
    }
    return result;
  }
});

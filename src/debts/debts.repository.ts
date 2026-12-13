import { Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { safeBigintToNumber } from '../common/money/money';
import { CreateDebtDto, RecordDebtPaymentDto } from './dto/debt.dto';

type DebtRow = {
  id: string;
  user_id: string;
  creditor_name: string;
  description: string;
  debt_date: string;
  original_amount_cents: string | number;
  expected_payment_date: string | null;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
};
type PaymentRow = {
  id: string;
  debt_id: string;
  amount_cents: string | number;
  payment_date: string;
};
const timestamp = (value: Date | string) => new Date(value).toISOString();

export function mapDebt(row: DebtRow, payments: PaymentRow[]) {
  return {
    id: row.id,
    userId: row.user_id,
    creditorName: row.creditor_name,
    description: row.description,
    debtDate: row.debt_date,
    originalAmountCents: safeBigintToNumber(
      row.original_amount_cents,
      'originalAmountCents',
    ),
    expectedPaymentDate: row.expected_payment_date,
    status: row.status,
    debtPayments: payments.map((payment) => ({
      id: payment.id,
      amountCents: safeBigintToNumber(payment.amount_cents, 'amountCents'),
      paymentDate: payment.payment_date,
    })),
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  };
}

@Injectable()
export class DebtsRepository {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const debts = await client.query<DebtRow>(
        `SELECT id,user_id,creditor_name,description,debt_date,original_amount_cents,
          expected_payment_date,status,created_at,updated_at
         FROM public.debts WHERE user_id=$1 ORDER BY debt_date DESC`,
        [userId],
      );
      if (!debts.rows.length) return [];
      const payments = await client.query<PaymentRow>(
        `SELECT id,debt_id,amount_cents,payment_date FROM public.debt_payments
         WHERE user_id=$1 AND debt_id=ANY($2::uuid[]) AND cancelled_at IS NULL
         ORDER BY payment_date DESC,created_at DESC`,
        [userId, debts.rows.map((row) => row.id)],
      );
      const grouped = groupBy(payments.rows, (row) => row.debt_id);
      return debts.rows.map((row) => mapDebt(row, grouped.get(row.id) ?? []));
    });
  }

  listPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM public.debts WHERE user_id=$1',
        [userId],
      );
      const debts = await client.query<DebtRow>(
        `SELECT id,user_id,creditor_name,description,debt_date,original_amount_cents,
          expected_payment_date,status,created_at,updated_at
         FROM public.debts WHERE user_id=$1
         ORDER BY debt_date DESC,id ASC LIMIT $2 OFFSET $3`,
        [userId, query.pageSize, offset],
      );
      const payments = debts.rows.length
        ? await client.query<PaymentRow>(
            `SELECT id,debt_id,amount_cents,payment_date FROM public.debt_payments
             WHERE user_id=$1 AND debt_id=ANY($2::uuid[]) AND cancelled_at IS NULL
             ORDER BY payment_date DESC,created_at DESC`,
            [userId, debts.rows.map((row) => row.id)],
          )
        : { rows: [] as PaymentRow[] };
      const grouped = groupBy(payments.rows, (row) => row.debt_id);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: debts.rows.map((row) =>
          mapDebt(row, grouped.get(row.id) ?? []),
        ),
      };
    });
  }

  create(userId: string, dto: CreateDebtDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<{ id: string }>(
        'SELECT public.create_debt($1,$2,$3,$4,$5) AS id',
        [
          dto.creditorName.trim(),
          dto.description.trim(),
          dto.originalAmountCents,
          dto.debtDate,
          dto.expectedPaymentDate || null,
        ],
      );
      return result.rows[0].id;
    });
  }

  pay(userId: string, id: string, dto: RecordDebtPaymentDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      await requireOwned(client, 'debts', id, userId, 'Dívida não encontrada.');
      const result = await client.query<{ id: string }>(
        'SELECT public.record_debt_payment($1,$2,$3,$4) AS id',
        [id, dto.amountCents, dto.paymentDate, dto.sourceAccountId],
      );
      return result.rows[0].id;
    });
  }

  undo(userId: string, paymentId: string, reason?: string | null) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owned = await client.query(
        'SELECT id FROM public.debt_payments WHERE id=$1 AND user_id=$2',
        [paymentId, userId],
      );
      if (!owned.rows[0])
        throw new NotFoundException('Pagamento da dívida não encontrado.');
      await client.query('SELECT public.undo_debt_payment($1,$2)', [
        paymentId,
        reason?.trim() || null,
      ]);
    });
  }
}

async function requireOwned(
  client: PoolClient,
  table: 'debts',
  id: string,
  userId: string,
  message: string,
) {
  const result = await client.query(
    `SELECT id FROM public.${table} WHERE id=$1 AND user_id=$2`,
    [id, userId],
  );
  if (!result.rows[0]) throw new NotFoundException(message);
}

function groupBy<T>(items: T[], key: (item: T) => string) {
  const result = new Map<string, T[]>();
  for (const item of items) {
    const value = key(item);
    result.set(value, [...(result.get(value) ?? []), item]);
  }
  return result;
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { safeBigintToNumber } from '../common/money/money';
import { CreateLoanDto, RecordLoanRepaymentDto } from './dto/loan.dto';

type LoanRow = {
  id: string;
  user_id: string;
  person_name: string;
  description: string;
  loan_date: string;
  original_amount_cents: string | number;
  expected_payment_date: string | null;
  status: string;
  disbursement_transaction_id: string;
  created_at: Date | string;
  updated_at: Date | string;
};
type RepaymentRow = {
  id: string;
  loan_receivable_id: string;
  amount_cents: string | number;
  payment_date: string;
};
const timestamp = (value: Date | string) => new Date(value).toISOString();

export function mapLoan(row: LoanRow, repayments: RepaymentRow[]) {
  return {
    id: row.id,
    userId: row.user_id,
    personName: row.person_name,
    description: row.description,
    loanDate: row.loan_date,
    originalAmountCents: safeBigintToNumber(
      row.original_amount_cents,
      'originalAmountCents',
    ),
    expectedPaymentDate: row.expected_payment_date,
    status: row.status,
    disbursementTransactionId: row.disbursement_transaction_id,
    loanRepayments: repayments.map((repayment) => ({
      id: repayment.id,
      amountCents: safeBigintToNumber(repayment.amount_cents, 'amountCents'),
      paymentDate: repayment.payment_date,
    })),
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  };
}

@Injectable()
export class LoansRepository {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const loans = await client.query<LoanRow>(
        `SELECT id,user_id,person_name,description,loan_date,original_amount_cents,
          expected_payment_date,status,disbursement_transaction_id,created_at,updated_at
         FROM public.loan_receivables WHERE user_id=$1 ORDER BY loan_date DESC`,
        [userId],
      );
      if (!loans.rows.length) return [];
      const repayments = await client.query<RepaymentRow>(
        `SELECT id,loan_receivable_id,amount_cents,payment_date FROM public.loan_repayments
         WHERE user_id=$1 AND loan_receivable_id=ANY($2::uuid[]) AND cancelled_at IS NULL
         ORDER BY payment_date DESC,created_at DESC`,
        [userId, loans.rows.map((row) => row.id)],
      );
      const grouped = groupBy(repayments.rows, (row) => row.loan_receivable_id);
      return loans.rows.map((row) => mapLoan(row, grouped.get(row.id) ?? []));
    });
  }

  listPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM public.loan_receivables WHERE user_id=$1',
        [userId],
      );
      const loans = await client.query<LoanRow>(
        `SELECT id,user_id,person_name,description,loan_date,original_amount_cents,
          expected_payment_date,status,disbursement_transaction_id,created_at,updated_at
         FROM public.loan_receivables WHERE user_id=$1
         ORDER BY loan_date DESC,id ASC LIMIT $2 OFFSET $3`,
        [userId, query.pageSize, offset],
      );
      const repayments = loans.rows.length
        ? await client.query<RepaymentRow>(
            `SELECT id,loan_receivable_id,amount_cents,payment_date FROM public.loan_repayments
             WHERE user_id=$1 AND loan_receivable_id=ANY($2::uuid[]) AND cancelled_at IS NULL
             ORDER BY payment_date DESC,created_at DESC`,
            [userId, loans.rows.map((row) => row.id)],
          )
        : { rows: [] as RepaymentRow[] };
      const grouped = groupBy(repayments.rows, (row) => row.loan_receivable_id);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: loans.rows.map((row) =>
          mapLoan(row, grouped.get(row.id) ?? []),
        ),
      };
    });
  }

  create(userId: string, dto: CreateLoanDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<{ id: string }>(
        'SELECT public.create_loan_receivable($1,$2,$3,$4,$5,$6) AS id',
        [
          dto.personName.trim(),
          dto.description.trim(),
          dto.originalAmountCents,
          dto.loanDate,
          dto.expectedPaymentDate || null,
          dto.sourceAccountId,
        ],
      );
      return result.rows[0].id;
    });
  }

  repay(userId: string, id: string, dto: RecordLoanRepaymentDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      await requireOwned(
        client,
        'loan_receivables',
        id,
        userId,
        'Empréstimo não encontrado.',
      );
      const result = await client.query<{ id: string }>(
        'SELECT public.record_loan_repayment($1,$2,$3,$4) AS id',
        [id, dto.amountCents, dto.paymentDate, dto.destinationAccountId],
      );
      return result.rows[0].id;
    });
  }

  undo(userId: string, repaymentId: string, reason?: string | null) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owned = await client.query(
        'SELECT id FROM public.loan_repayments WHERE id=$1 AND user_id=$2',
        [repaymentId, userId],
      );
      if (!owned.rows[0])
        throw new NotFoundException('Devolução de empréstimo não encontrada.');
      await client.query('SELECT public.undo_loan_repayment($1,$2)', [
        repaymentId,
        reason?.trim() || null,
      ]);
    });
  }
}

async function requireOwned(
  client: PoolClient,
  table: 'loan_receivables',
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

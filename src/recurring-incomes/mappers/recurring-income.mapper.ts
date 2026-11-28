import { UnprocessableEntityException } from '@nestjs/common';
import { safeBigintToNumber } from '../../common/money/money';

export type RecurringIncomeRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  amount_cents: string | number;
  income_source_id: string;
  source_name: string | null;
  work_name: string | null;
  expected_day: number | null;
  destination_account_id: string | null;
  starts_on: string;
  ends_on: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};
export type RecurringOccurrenceRow = {
  id: string;
  user_id: string;
  recurring_income_id: string;
  period_month: string;
  expected_date: string | null;
  expected_amount_cents: string | number;
  income_source_id: string | null;
  name_snapshot: string;
  description_snapshot: string | null;
  work_name_snapshot: string | null;
  destination_account_id_snapshot: string | null;
  status: string;
  received_transaction_id: string | null;
  received_at: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  joined_source_id: string | null;
  joined_source_name: string | null;
  joined_source_active: boolean | null;
  transaction_amount_cents: string | number | null;
  transaction_date: string | null;
  transaction_destination_account_id: string | null;
};
function cents(value: string | number, field: string): number {
  try {
    return safeBigintToNumber(value, field);
  } catch {
    throw new UnprocessableEntityException({
      code: 'MONEY_OUT_OF_RANGE',
      message: 'Um valor monetário excede a faixa segura de centavos.',
      details: { field },
    });
  }
}
function timestamp(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
export function mapRecurringIncome(row: RecurringIncomeRow) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    amountCents: cents(row.amount_cents, 'amountCents'),
    incomeSourceId: row.income_source_id,
    sourceName: row.source_name,
    workName: row.work_name,
    expectedDay: row.expected_day,
    destinationAccountId: row.destination_account_id,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    isActive: row.is_active,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    archivedAt: timestamp(row.archived_at),
  };
}
export function mapRecurringOccurrence(row: RecurringOccurrenceRow) {
  const incomeSource =
    row.joined_source_id === null
      ? null
      : {
          id: row.joined_source_id,
          name: row.joined_source_name,
          isActive: row.joined_source_active,
        };
  const receivedTransaction =
    row.received_transaction_id === null
      ? null
      : {
          amountCents: cents(
            row.transaction_amount_cents ?? 0,
            'receivedTransaction.amountCents',
          ),
          transactionDate: row.transaction_date,
          destinationAccountId: row.transaction_destination_account_id,
        };
  return {
    id: row.id,
    userId: row.user_id,
    recurringIncomeId: row.recurring_income_id,
    periodMonth: row.period_month,
    expectedDate: row.expected_date,
    expectedAmountCents: cents(
      row.expected_amount_cents,
      'expectedAmountCents',
    ),
    incomeSourceId: row.income_source_id,
    nameSnapshot: row.name_snapshot,
    descriptionSnapshot: row.description_snapshot,
    workNameSnapshot: row.work_name_snapshot,
    destinationAccountIdSnapshot: row.destination_account_id_snapshot,
    status: row.status,
    receivedTransactionId: row.received_transaction_id,
    receivedAt: row.received_at,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    incomeSource,
    receivedTransaction,
  };
}

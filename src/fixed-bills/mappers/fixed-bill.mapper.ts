import { UnprocessableEntityException } from '@nestjs/common';
import { safeBigintToNumber } from '../../common/money/money';

export type FixedBillRow = {
  id: string;
  user_id: string;
  name: string;
  category_id: string;
  estimated_amount_cents: string | number;
  expected_day: number | null;
  is_active: boolean;
  starts_on: string;
  ends_on: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};
export type FixedBillOccurrenceRow = {
  id: string;
  user_id: string;
  fixed_bill_id: string;
  period_month: string;
  reserved_amount_cents: string | number;
  actual_amount_cents: string | number | null;
  status: string;
  payment_transaction_id: string | null;
  paid_at: string | null;
  name_snapshot: string;
  category_id_snapshot: string;
  created_at: Date | string;
  updated_at: Date | string;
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
export function mapFixedBill(row: FixedBillRow) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    categoryId: row.category_id,
    estimatedAmountCents: cents(
      row.estimated_amount_cents,
      'estimatedAmountCents',
    ),
    expectedDay: row.expected_day,
    isActive: row.is_active,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    archivedAt: timestamp(row.archived_at),
  };
}
export function mapFixedBillOccurrence(row: FixedBillOccurrenceRow) {
  return {
    id: row.id,
    userId: row.user_id,
    fixedBillId: row.fixed_bill_id,
    periodMonth: row.period_month,
    reservedAmountCents: cents(
      row.reserved_amount_cents,
      'reservedAmountCents',
    ),
    actualAmountCents:
      row.actual_amount_cents === null
        ? null
        : cents(row.actual_amount_cents, 'actualAmountCents'),
    status: row.status,
    paymentTransactionId: row.payment_transaction_id,
    paidAt: row.paid_at,
    nameSnapshot: row.name_snapshot,
    categoryIdSnapshot: row.category_id_snapshot,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  };
}

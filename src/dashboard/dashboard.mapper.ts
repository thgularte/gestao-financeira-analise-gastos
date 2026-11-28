import { UnprocessableEntityException } from '@nestjs/common';
import { safeBigintToNumber } from '../common/money/money';

export type DashboardAccountRow = {
  id: string;
  name: string;
  account_type: string;
  initial_balance_cents: string | number;
  initial_balance_date: string;
};

export type DashboardTransactionRow = {
  id: string;
  transaction_type: string;
  transaction_date: string;
  description: string;
  amount_cents: string | number;
  source_account_id: string | null;
  destination_account_id: string | null;
  is_essential: boolean | null;
  created_at: Date | string;
};

export function mapDashboardAccount(row: DashboardAccountRow) {
  return {
    id: row.id,
    name: row.name,
    account_type: row.account_type,
    initial_balance_cents: safeDashboardBigintToNumber(
      row.initial_balance_cents,
      'initialBalanceCents',
    ),
    initial_balance_date: row.initial_balance_date,
  };
}

export function mapDashboardTransaction(row: DashboardTransactionRow) {
  return {
    id: row.id,
    transaction_type: row.transaction_type,
    transaction_date: row.transaction_date,
    description: row.description,
    amount_cents: safeDashboardBigintToNumber(row.amount_cents, 'amountCents'),
    source_account_id: row.source_account_id,
    destination_account_id: row.destination_account_id,
    is_essential: row.is_essential,
    created_at: new Date(row.created_at).toISOString(),
  };
}

function safeDashboardBigintToNumber(value: unknown, field: string) {
  try {
    return safeBigintToNumber(value, field);
  } catch {
    throw new UnprocessableEntityException(
      `${field} excede a faixa segura de centavos inteiros.`,
    );
  }
}

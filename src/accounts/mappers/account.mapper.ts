import { safeBigintToNumber } from '../../common/money/money';

export type AccountRow = {
  id: string;
  user_id: string;
  name: string;
  institution_name: string | null;
  account_type: string;
  initial_balance_cents: string | number;
  initial_balance_date: string;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};

function isoTimestamp(value: Date | string | null) {
  return value === null ? null : new Date(value).toISOString();
}

export function mapAccount(row: AccountRow) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    institutionName: row.institution_name,
    accountType: row.account_type,
    initialBalanceCents: safeBigintToNumber(
      row.initial_balance_cents,
      'initialBalanceCents',
    ),
    initialBalanceDate: row.initial_balance_date,
    isActive: row.is_active,
    createdAt: isoTimestamp(row.created_at),
    updatedAt: isoTimestamp(row.updated_at),
    archivedAt: isoTimestamp(row.archived_at),
  };
}

export function mapBalanceTransaction(row: {
  transaction_type: string;
  transaction_date: string;
  amount_cents: string | number;
  source_account_id: string | null;
  destination_account_id: string | null;
}) {
  return {
    transactionType: row.transaction_type,
    transactionDate: row.transaction_date,
    amountCents: safeBigintToNumber(row.amount_cents),
    sourceAccountId: row.source_account_id,
    destinationAccountId: row.destination_account_id,
  };
}

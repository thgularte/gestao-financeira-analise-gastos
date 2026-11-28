import { safeBigintToNumber } from '../../common/money/money';

export type TransactionRow = {
  id: string;
  user_id: string;
  transaction_type: string;
  transaction_date: string;
  description: string;
  amount_cents: string | number;
  category_id: string | null;
  is_essential: boolean | null;
  payment_method: string | null;
  source_account_id: string | null;
  destination_account_id: string | null;
  income_source_id: string | null;
  work_project: string | null;
  notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  cancelled_at: Date | string | null;
};

export function mapTransaction(row: TransactionRow) {
  return {
    id: row.id,
    userId: row.user_id,
    transactionType: row.transaction_type,
    transactionDate: row.transaction_date,
    description: row.description,
    amountCents: safeBigintToNumber(row.amount_cents, 'amountCents'),
    categoryId: row.category_id,
    isEssential: row.is_essential,
    paymentMethod: row.payment_method,
    sourceAccountId: row.source_account_id,
    destinationAccountId: row.destination_account_id,
    incomeSourceId: row.income_source_id,
    workProject: row.work_project,
    notes: row.notes,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    cancelledAt:
      row.cancelled_at === null
        ? null
        : new Date(row.cancelled_at).toISOString(),
  };
}

export type HistoryRow = TransactionRow & {
  budget_period_id: string | null;
  reserve_id: string | null;
  reserve_use_amount_cents: string | number | null;
  category_name: string | null;
  source_account_name: string | null;
  destination_account_name: string | null;
  income_source_name: string | null;
};

export function mapHistoryEntry(row: HistoryRow) {
  return {
    transaction: mapTransaction(row),
    budgetPeriodId: row.budget_period_id,
    reserveId: row.reserve_id,
    reserveUseAmountCents:
      row.reserve_use_amount_cents === null
        ? null
        : safeBigintToNumber(
            row.reserve_use_amount_cents,
            'reserveUseAmountCents',
          ),
    categoryName: row.category_name,
    sourceAccountName: row.source_account_name,
    destinationAccountName: row.destination_account_name,
    incomeSourceName: row.income_source_name,
  };
}

export type HistoryAccountRow = {
  id: string;
  name: string;
  is_active: boolean;
  account_type: string;
};

export type HistoryCategoryRow = {
  id: string;
  name: string;
  is_active: boolean;
};

export const mapHistoryAccount = (row: HistoryAccountRow) => ({
  id: row.id,
  name: row.name,
  isActive: row.is_active,
  accountType: row.account_type,
});

export const mapHistoryCategory = (row: HistoryCategoryRow) => ({
  id: row.id,
  name: row.name,
  isActive: row.is_active,
});

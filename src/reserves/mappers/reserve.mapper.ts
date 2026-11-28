import { safeBigintToNumber } from '../../common/money/money';

export type ReserveRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  target_amount_cents: string | number | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};
export type ReserveMovementRow = {
  id: string;
  reserve_id: string;
  movement_type: 'ADD' | 'USE' | 'RELEASE';
  amount_cents: string | number;
  movement_date: string;
  notes: string | null;
  created_at: Date | string;
  cancelled_at: Date | string | null;
};
const timestamp = (v: Date | string | null) =>
  v === null ? null : new Date(v).toISOString();
export function mapReserveRow(r: ReserveRow) {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    description: r.description,
    targetAmountCents:
      r.target_amount_cents === null
        ? null
        : safeBigintToNumber(r.target_amount_cents, 'targetAmountCents'),
    isActive: r.is_active,
    createdAt: timestamp(r.created_at),
    updatedAt: timestamp(r.updated_at),
    archivedAt: timestamp(r.archived_at),
  };
}
export function mapReserveMovement(r: ReserveMovementRow) {
  return {
    id: r.id,
    reserveId: r.reserve_id,
    movementType: r.movement_type,
    amountCents: safeBigintToNumber(r.amount_cents, 'amountCents'),
    movementDate: r.movement_date,
    notes: r.notes,
    createdAt: timestamp(r.created_at),
    cancelledAt: timestamp(r.cancelled_at),
  };
}
export type InvestmentRow = {
  id: string;
  user_id: string;
  account_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};
export type ValuationRow = {
  id: string;
  user_id: string;
  investment_id: string;
  valuation_date: string;
  observed_balance_cents: string | number;
  notes: string | null;
  created_at: Date | string;
  cancelled_at: Date | string | null;
};
export type InvestmentTransactionRow = {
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
  notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  income_source_id: string | null;
  work_project: string | null;
  cancelled_at: Date | string | null;
};
export function mapInvestment(r: InvestmentRow) {
  return {
    id: r.id,
    userId: r.user_id,
    accountId: r.account_id,
    name: r.name,
    description: r.description,
    isActive: r.is_active,
    createdAt: timestamp(r.created_at),
    updatedAt: timestamp(r.updated_at),
    archivedAt: timestamp(r.archived_at),
  };
}
export function mapValuation(r: ValuationRow) {
  return {
    id: r.id,
    userId: r.user_id,
    investmentId: r.investment_id,
    valuationDate: r.valuation_date,
    observedBalanceCents: safeBigintToNumber(
      r.observed_balance_cents,
      'observedBalanceCents',
    ),
    notes: r.notes,
    createdAt: timestamp(r.created_at),
    cancelledAt: timestamp(r.cancelled_at),
  };
}
export function mapInvestmentTransaction(r: InvestmentTransactionRow) {
  return {
    id: r.id,
    userId: r.user_id,
    transactionType: r.transaction_type,
    transactionDate: r.transaction_date,
    description: r.description,
    amountCents: safeBigintToNumber(r.amount_cents, 'amountCents'),
    categoryId: r.category_id,
    isEssential: r.is_essential,
    paymentMethod: r.payment_method,
    sourceAccountId: r.source_account_id,
    destinationAccountId: r.destination_account_id,
    notes: r.notes,
    createdAt: timestamp(r.created_at),
    updatedAt: timestamp(r.updated_at),
    incomeSourceId: r.income_source_id,
    workProject: r.work_project,
    cancelledAt: timestamp(r.cancelled_at),
  };
}

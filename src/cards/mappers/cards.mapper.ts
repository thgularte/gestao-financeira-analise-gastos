import { safeBigintToNumber } from '../../common/money/money';

export type CardRow = {
  id: string;
  user_id: string;
  name: string;
  institution_name: string | null;
  closing_day: number;
  due_day: number;
  credit_limit_cents: string | number | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};
export const mapCard = (r: CardRow) => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  institutionName: r.institution_name,
  closingDay: r.closing_day,
  dueDay: r.due_day,
  creditLimitCents:
    r.credit_limit_cents === null
      ? null
      : safeBigintToNumber(r.credit_limit_cents, 'creditLimitCents'),
  isActive: r.is_active,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
  archivedAt:
    r.archived_at === null ? null : new Date(r.archived_at).toISOString(),
});

export type CancelledPurchaseRow = {
  purchase_id: string;
  description: string;
  cancelled_at: Date | string;
};
export const mapCancelledPurchase = (r: CancelledPurchaseRow) => ({
  id: r.purchase_id,
  description: r.description,
  cancelledAt: new Date(r.cancelled_at).toISOString(),
});

export type InstallmentRow = {
  statement_month: string;
  amount_cents: string | number;
};
export const mapMonthlyInstallment = (r: InstallmentRow) => ({
  statementMonth: r.statement_month,
  amountCents: safeBigintToNumber(r.amount_cents, 'amountCents'),
});

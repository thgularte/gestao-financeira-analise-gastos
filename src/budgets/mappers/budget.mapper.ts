import { UnprocessableEntityException } from '@nestjs/common';
import { safeBigintToNumber } from '../../common/money/money';

export interface BudgetRow {
  id: string;
  user_id: string;
  name: string;
  category_id: string | null;
  monthly_amount_cents: string | number;
  is_active: boolean;
  starts_on: string;
  ends_on: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
}

export interface BudgetPeriodRow {
  id: string;
  user_id: string;
  budget_id: string;
  period_month: string;
  reserved_amount_cents: string | number;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface BudgetPeriodChoiceRow extends BudgetPeriodRow {
  budget_name: string;
  category_id: string | null;
  is_active: boolean;
  starts_on: string;
  ends_on: string | null;
  archived_at: Date | string | null;
}

export interface BudgetUsageRow {
  budget_period_id: string;
  used_amount_cents: string | number;
}

function mapCents(value: string | number, field: string): number {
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

function mapTimestamp(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

export function mapBudget(row: BudgetRow) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    categoryId: row.category_id,
    monthlyAmountCents: mapCents(
      row.monthly_amount_cents,
      'monthlyAmountCents',
    ),
    isActive: row.is_active,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    createdAt: mapTimestamp(row.created_at),
    updatedAt: mapTimestamp(row.updated_at),
    archivedAt: mapTimestamp(row.archived_at),
  };
}

export function mapBudgetPeriod(row: BudgetPeriodRow) {
  return {
    id: row.id,
    userId: row.user_id,
    budgetId: row.budget_id,
    periodMonth: row.period_month,
    reservedAmountCents: mapCents(
      row.reserved_amount_cents,
      'reservedAmountCents',
    ),
    createdAt: mapTimestamp(row.created_at),
    updatedAt: mapTimestamp(row.updated_at),
  };
}

export function mapBudgetUsage(row: BudgetUsageRow) {
  return {
    budgetPeriodId: row.budget_period_id,
    usedAmountCents: mapCents(row.used_amount_cents, 'usedAmountCents'),
  };
}

export function mapBudgetPeriodChoice(
  row: BudgetPeriodChoiceRow,
  usedAmountCents: number,
) {
  const reservedAmountCents = mapCents(
    row.reserved_amount_cents,
    'reservedAmountCents',
  );
  const remainingAmountCents = reservedAmountCents - usedAmountCents;
  if (!Number.isSafeInteger(remainingAmountCents)) {
    throw new UnprocessableEntityException({
      code: 'MONEY_OUT_OF_RANGE',
      message: 'O saldo restante excede a faixa segura de centavos.',
      details: { field: 'remainingAmountCents' },
    });
  }

  return {
    id: row.id,
    userId: row.user_id,
    budgetId: row.budget_id,
    periodMonth: row.period_month,
    reservedAmountCents,
    usedAmountCents,
    remainingAmountCents,
    budgetName: row.budget_name,
    categoryId: row.category_id,
    isActive: row.is_active,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    archivedAt: mapTimestamp(row.archived_at),
  };
}

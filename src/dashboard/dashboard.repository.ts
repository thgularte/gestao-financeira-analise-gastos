import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../common/database/database.service';
import { safeBigintToNumber } from '../common/money/money';
import {
  calculateDashboardSummary,
  calculateNextMonthProjection,
  type DashboardCategory,
} from './dashboard.calculations';
import {
  mapDashboardAccount,
  mapDashboardTransaction,
  type DashboardAccountRow,
  type DashboardTransactionRow,
} from './dashboard.mapper';

type AmountRow = { amount_cents: string | number };
type CommitmentRow = {
  fixed_bill_cents: string | number;
  budget_cents: string | number;
  reserve_cents: string | number;
};
type CardInstallmentRow = {
  essential_cents: string | number;
  non_essential_cents: string | number;
};
type CategoryRow = {
  category_id: string;
  category_name: string;
  amount_cents: string | number;
};

@Injectable()
export class DashboardRepository {
  constructor(private readonly database: DatabaseService) {}

  getSummary(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const accounts = await client.query<DashboardAccountRow>(
        `SELECT id,name,account_type,initial_balance_cents,initial_balance_date
           FROM public.accounts WHERE user_id=$1 AND is_active=true AND archived_at IS NULL`,
        [userId],
      );
      const transactions = await client.query<DashboardTransactionRow>(
        `SELECT id,transaction_type,transaction_date,description,amount_cents,
             source_account_id,destination_account_id,is_essential,created_at
           FROM public.transactions WHERE user_id=$1 AND cancelled_at IS NULL`,
        [userId],
      );
      const commitments = await this.getCommitmentRows(client, userId, month);
      const statement = await this.getStatementCommitment(client, month);
      const installments = await this.getCardInstallmentBreakdown(
        client,
        month,
      );
      const categories = await this.getCategorySpendingRows(client, month);
      const commitmentAmounts = mapCommitmentRows(commitments.rows[0]);
      const statementCents = safeDashboardBigintToNumber(
        statement.amount_cents,
        'statementCommitmentCents',
      );
      const cardBreakdown = mapCardInstallments(installments.rows[0]);
      return calculateDashboardSummary(
        accounts.rows.map(mapDashboardAccount),
        transactions.rows.map(mapDashboardTransaction),
        month,
        { ...commitmentAmounts, statementCents },
        cardBreakdown,
        categories.rows.map(mapCategory),
      );
    });
  }

  getCommitments(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const commitments = await this.getCommitmentRows(client, userId, month);
      const statement = await this.getStatementCommitment(client, month);
      const amounts = {
        ...mapCommitmentRows(commitments.rows[0]),
        statementCents: safeDashboardBigintToNumber(
          statement.amount_cents,
          'statementCommitmentCents',
        ),
      };
      const totalCommittedCents = [
        amounts.fixedBillCents,
        amounts.budgetCents,
        amounts.reserveCents,
        amounts.statementCents,
      ].reduce((sum, value) => safeSum(sum, value), 0);
      return {
        monthStart: month,
        fixedBillCommitmentCents: amounts.fixedBillCents,
        budgetCommitmentCents: amounts.budgetCents,
        reserveCommitmentCents: amounts.reserveCents,
        statementCommitmentCents: amounts.statementCents,
        totalCommittedCents,
      };
    });
  }

  getCategorySpending(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await this.getCategorySpendingRows(client, month);
      return result.rows.map(mapCategory);
    });
  }

  getCardInstallments(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) =>
      mapCardInstallments(
        (await this.getCardInstallmentBreakdown(client, month)).rows[0],
      ),
    );
  }

  getNextMonthProjection(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const periodMonth = nextMonthStart(month);
      const incomes = await client.query<{
        expected_amount_cents: string | number;
        status: string;
      }>(
        `SELECT expected_amount_cents,status FROM public.recurring_income_occurrences
           WHERE user_id=$1 AND period_month=$2`,
        [userId, periodMonth],
      );
      const bills = await client.query<{
        reserved_amount_cents: string | number;
        status: string;
      }>(
        `SELECT reserved_amount_cents,status FROM public.fixed_bill_occurrences
           WHERE user_id=$1 AND period_month=$2`,
        [userId, periodMonth],
      );
      const budgets = await client.query<{
        reserved_amount_cents: string | number;
      }>(
        `SELECT reserved_amount_cents FROM public.budget_periods
           WHERE user_id=$1 AND period_month=$2`,
        [userId, periodMonth],
      );
      const installments = await client.query<{
        statement_month: string;
        amount_cents: string | number;
      }>(
        `SELECT statement_month,amount_cents FROM public.credit_installments
           WHERE user_id=$1 AND statement_month=$2`,
        [userId, periodMonth],
      );
      return calculateNextMonthProjection({
        periodMonth,
        incomeOccurrences: incomes.rows.map((row) => ({
          expectedAmountCents: safeDashboardBigintToNumber(
            row.expected_amount_cents,
          ),
          status: row.status,
        })),
        fixedBillOccurrences: bills.rows.map((row) => ({
          reservedAmountCents: safeDashboardBigintToNumber(
            row.reserved_amount_cents,
          ),
          status: row.status,
        })),
        budgetPeriods: budgets.rows.map((row) => ({
          reservedAmountCents: safeDashboardBigintToNumber(
            row.reserved_amount_cents,
          ),
        })),
        installments: installments.rows.map((row) => ({
          statementMonth: row.statement_month,
          amountCents: safeDashboardBigintToNumber(row.amount_cents),
        })),
      });
    });
  }

  private getCommitmentRows(client: PoolClient, userId: string, month: string) {
    return client.query<CommitmentRow>(
      `SELECT
         COALESCE((SELECT sum(f.reserved_amount_cents) FROM public.fixed_bill_occurrences f
           WHERE f.user_id=$1 AND f.period_month=$2 AND f.status='PENDING'),0)::bigint AS fixed_bill_cents,
         COALESCE((SELECT sum(b.reserved_amount_cents) FROM public.budget_periods b
           WHERE b.user_id=$1 AND b.period_month=$2),0)::bigint AS budget_cents,
         COALESCE((SELECT sum(r.balance_cents) FROM (
           SELECT rv.id,COALESCE(sum(CASE WHEN m.cancelled_at IS NOT NULL THEN 0
             WHEN m.movement_type='ADD' THEN m.amount_cents ELSE -m.amount_cents END),0)::bigint AS balance_cents
           FROM public.reserves rv LEFT JOIN public.reserve_movements m
             ON m.user_id=rv.user_id AND m.reserve_id=rv.id
           WHERE rv.user_id=$1 AND rv.is_active=true AND rv.archived_at IS NULL
           GROUP BY rv.id
         ) r WHERE r.balance_cents > 0),0)::bigint AS reserve_cents`,
      [userId, month],
    );
  }

  private async getStatementCommitment(client: PoolClient, month: string) {
    const result = await client.query<AmountRow>(
      'SELECT public.get_card_statement_commitment($1::date) AS amount_cents',
      [month],
    );
    return result.rows[0];
  }

  private getCardInstallmentBreakdown(client: PoolClient, month: string) {
    return client.query<CardInstallmentRow>(
      'SELECT essential_cents,non_essential_cents FROM public.get_dashboard_card_installment_breakdown($1::date)',
      [month],
    );
  }

  private getCategorySpendingRows(client: PoolClient, month: string) {
    return client.query<CategoryRow>(
      'SELECT category_id,category_name,amount_cents FROM public.get_dashboard_category_spending($1::date)',
      [month],
    );
  }
}

function mapCommitmentRows(row: CommitmentRow) {
  if (!row)
    throw new Error('O PostgreSQL não retornou os compromissos do dashboard.');
  const amounts = {
    fixedBillCents: safeDashboardBigintToNumber(
      row.fixed_bill_cents,
      'fixedBillCommitmentCents',
    ),
    budgetCents: safeDashboardBigintToNumber(
      row.budget_cents,
      'budgetCommitmentCents',
    ),
    reserveCents: safeDashboardBigintToNumber(
      row.reserve_cents,
      'reserveCommitmentCents',
    ),
  };
  for (const value of Object.values(amounts)) {
    if (value < 0)
      throw new Error('Um compromisso retornado pelo PostgreSQL é negativo.');
  }
  return amounts;
}

function mapCardInstallments(row: CardInstallmentRow) {
  if (!row)
    throw new Error('O PostgreSQL não retornou a classificação das parcelas.');
  const essentialCents = safeDashboardBigintToNumber(
    row.essential_cents,
    'essentialCents',
  );
  const nonEssentialCents = safeDashboardBigintToNumber(
    row.non_essential_cents,
    'nonEssentialCents',
  );
  if (essentialCents < 0 || nonEssentialCents < 0)
    throw new Error('A classificação das parcelas não pode ser negativa.');
  return {
    essentialCents,
    nonEssentialCents,
    totalCents: safeSum(essentialCents, nonEssentialCents),
  };
}

function mapCategory(row: CategoryRow): DashboardCategory {
  return {
    categoryId: row.category_id,
    categoryName: row.category_name,
    amountCents: safeDashboardBigintToNumber(row.amount_cents, 'amountCents'),
  };
}

function safeSum(left: number, right: number) {
  const result = left + right;
  if (!Number.isSafeInteger(result))
    throw new UnprocessableEntityException(
      'Os compromissos excedem a faixa segura de centavos.',
    );
  return result;
}

function safeDashboardBigintToNumber(value: unknown, field = 'amountCents') {
  try {
    return safeBigintToNumber(value, field);
  } catch {
    throw new UnprocessableEntityException(
      `${field} excede a faixa segura de centavos inteiros.`,
    );
  }
}

function nextMonthStart(month: string) {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  return monthNumber === 12
    ? `${String(year + 1).padStart(4, '0')}-01-01`
    : `${String(year).padStart(4, '0')}-${String(monthNumber + 1).padStart(2, '0')}-01`;
}

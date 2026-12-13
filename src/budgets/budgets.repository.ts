import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { safeBigintToNumber } from '../common/money/money';
import { CreateBudgetDto } from './dto/budget.dto';
import {
  BudgetPeriodChoiceRow,
  BudgetPeriodRow,
  BudgetRow,
  BudgetUsageRow,
  mapBudget,
  mapBudgetPeriod,
  mapBudgetPeriodChoice,
  mapBudgetUsage,
} from './mappers/budget.mapper';

const budgetColumns = `id, user_id, name, category_id, monthly_amount_cents,
  is_active, starts_on, ends_on, created_at, updated_at, archived_at`;
const periodColumns = `id, user_id, budget_id, period_month,
  reserved_amount_cents, created_at, updated_at`;

@Injectable()
export class BudgetsRepository {
  constructor(private readonly database: DatabaseService) {}

  async listAll(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<BudgetRow>(
        `SELECT ${budgetColumns}
         FROM public.budgets
         WHERE user_id = $1
         ORDER BY starts_on DESC, created_at DESC`,
        [userId],
      );
      return result.rows.map(mapBudget);
    });
  }

  listPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM public.budgets WHERE user_id = $1',
        [userId],
      );
      const result = await client.query<BudgetRow>(
        `SELECT ${budgetColumns} FROM public.budgets WHERE user_id = $1
         ORDER BY starts_on DESC, created_at DESC, id ASC
         LIMIT $2 OFFSET $3`,
        [userId, query.pageSize, offset],
      );
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapBudget),
      };
    });
  }

  async create(userId: string, input: CreateBudgetDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      if (input.categoryId) {
        const category = await client.query<{ id: string }>(
          `SELECT id FROM public.categories WHERE user_id = $1 AND id = $2`,
          [userId, input.categoryId],
        );
        if (category.rowCount !== 1) {
          throw new NotFoundException('A categoria não foi encontrada.');
        }
      }

      const result = await client.query<BudgetRow>(
        `INSERT INTO public.budgets (
           user_id, name, category_id, monthly_amount_cents,
           starts_on, ends_on, is_active
         ) VALUES ($1, btrim($2), $3::uuid, $4::bigint, $5::date, $6::date, $7)
         RETURNING ${budgetColumns}`,
        [
          userId,
          input.name,
          input.categoryId ?? null,
          input.monthlyAmountCents,
          input.startsOn,
          input.endsOn ?? null,
          input.isActive,
        ],
      );
      return mapBudget(result.rows[0]);
    });
  }

  async generateForMonth(userId: string, month: string): Promise<number> {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<{ generated: number }>(
        `SELECT public.generate_budget_periods($1::date) AS generated`,
        [month],
      );
      return safeBigintToNumber(result.rows[0].generated, 'generated');
    });
  }

  async listForMonth(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<BudgetPeriodRow>(
        `SELECT ${periodColumns}
         FROM public.budget_periods
         WHERE user_id = $1 AND period_month = $2::date
         ORDER BY created_at ASC`,
        [userId, month],
      );
      return result.rows.map(mapBudgetPeriod);
    });
  }

  async listUsageForMonth(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<BudgetUsageRow>(
        `SELECT * FROM public.get_budget_period_usage($1::date)`,
        [month],
      );
      return result.rows.map(mapBudgetUsage);
    });
  }

  async listChoicesForMonth(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const [periods, usage] = await Promise.all([
        client.query<BudgetPeriodChoiceRow>(
          `SELECT bp.id, bp.user_id, bp.budget_id, bp.period_month,
             bp.reserved_amount_cents, bp.created_at, bp.updated_at,
             b.name AS budget_name, b.category_id, b.is_active,
             b.starts_on, b.ends_on, b.archived_at
           FROM public.budget_periods bp
           JOIN public.budgets b
             ON b.user_id = bp.user_id AND b.id = bp.budget_id
           WHERE bp.user_id = $1 AND bp.period_month = $2::date
           ORDER BY bp.created_at ASC`,
          [userId, month],
        ),
        client.query<BudgetUsageRow>(
          `SELECT * FROM public.get_budget_period_usage($1::date)`,
          [month],
        ),
      ]);
      const usedByPeriod = new Map(
        usage.rows.map((row) => [
          row.budget_period_id,
          mapBudgetUsage(row).usedAmountCents,
        ]),
      );
      return periods.rows.map((row) =>
        mapBudgetPeriodChoice(row, usedByPeriod.get(row.id) ?? 0),
      );
    });
  }
}

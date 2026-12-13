import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateRecurringIncomeDto } from './dto/recurring-income.dto';
import {
  mapRecurringIncome,
  mapRecurringOccurrence,
  RecurringIncomeRow,
  RecurringOccurrenceRow,
} from './mappers/recurring-income.mapper';

const incomeColumns = `id,user_id,name,description,amount_cents,income_source_id,source_name,work_name,expected_day,destination_account_id,starts_on,ends_on,is_active,created_at,updated_at,archived_at`;
const occurrenceColumns = `o.id,o.user_id,o.recurring_income_id,o.period_month,o.expected_date,o.expected_amount_cents,o.income_source_id,o.name_snapshot,o.description_snapshot,o.work_name_snapshot,o.destination_account_id_snapshot,o.status,o.received_transaction_id,o.received_at,o.created_at,o.updated_at,s.id AS joined_source_id,s.name AS joined_source_name,s.is_active AS joined_source_active,t.amount_cents AS transaction_amount_cents,t.transaction_date,t.destination_account_id AS transaction_destination_account_id`;

@Injectable()
export class RecurringIncomesRepository {
  constructor(private readonly database: DatabaseService) {}
  async listAll(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<RecurringIncomeRow>(
        `SELECT ${incomeColumns} FROM public.recurring_incomes WHERE user_id=$1 ORDER BY starts_on DESC,created_at DESC`,
        [userId],
      );
      return r.rows.map(mapRecurringIncome);
    });
  }
  listPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM public.recurring_incomes WHERE user_id=$1',
        [userId],
      );
      const result = await client.query<RecurringIncomeRow>(
        `SELECT ${incomeColumns} FROM public.recurring_incomes WHERE user_id=$1
         ORDER BY starts_on DESC,created_at DESC,id ASC LIMIT $2 OFFSET $3`,
        [userId, query.pageSize, offset],
      );
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapRecurringIncome),
      };
    });
  }
  async create(userId: string, input: CreateRecurringIncomeDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const source = await client.query(
        `SELECT 1 FROM public.income_sources WHERE id=$1 AND user_id=$2 AND is_active`,
        [input.incomeSourceId, userId],
      );
      if (!source.rowCount)
        throw new NotFoundException(
          'A fonte de renda ativa não foi encontrada.',
        );
      if (input.destinationAccountId) {
        const account = await client.query(
          `SELECT 1 FROM public.accounts WHERE id=$1 AND user_id=$2`,
          [input.destinationAccountId, userId],
        );
        if (!account.rowCount)
          throw new NotFoundException('A conta de destino não foi encontrada.');
      }
      const r = await client.query<RecurringIncomeRow>(
        `INSERT INTO public.recurring_incomes(user_id,name,description,amount_cents,income_source_id,source_name,work_name,expected_day,destination_account_id,starts_on,ends_on,is_active) VALUES($1,btrim($2),$3,$4::bigint,$5,$6,$7,$8::smallint,$9,$10::date,$11::date,$12) RETURNING ${incomeColumns}`,
        [
          userId,
          input.name,
          input.description?.trim() || null,
          input.amountCents,
          input.incomeSourceId,
          input.sourceName?.trim() || null,
          input.workName?.trim() || null,
          input.expectedDay ?? null,
          input.destinationAccountId ?? null,
          input.startsOn,
          input.endsOn ?? null,
          input.isActive ?? true,
        ],
      );
      const created = mapRecurringIncome(r.rows[0]);
      await client.query(
        `INSERT INTO public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
         VALUES ($1, 'RECURRING_INCOME_CONFIG', $2, 'CREATE', '{}'::jsonb, $3::jsonb, $4)`,
        [userId, created.id, JSON.stringify(created), null],
      );
      return created;
    });
  }
  async update(
    userId: string,
    id: string,
    input: CreateRecurringIncomeDto,
    reason?: string | null,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<RecurringIncomeRow>(
        `SELECT * FROM public.update_recurring_income_configuration($1::uuid,$2::text,$3::text,$4::bigint,$5::uuid,$6::text,$7::smallint,$8::uuid,$9::date,$10::date,$11::text)`,
        [
          id,
          input.name,
          input.description?.trim() || null,
          input.amountCents,
          input.incomeSourceId,
          input.workName?.trim() || null,
          input.expectedDay ?? null,
          input.destinationAccountId ?? null,
          input.startsOn,
          input.endsOn ?? null,
          reason?.trim() || null,
        ],
      );
      return mapRecurringIncome(r.rows[0]);
    });
  }
  async deactivate(userId: string, id: string, reason?: string | null) {
    await this.database.withUserTransaction(userId, (c) =>
      c.query(`SELECT public.deactivate_recurring_income($1::uuid,$2::text)`, [
        id,
        reason?.trim() || null,
      ]),
    );
  }
  async deleteIfUnused(userId: string, id: string, reason?: string | null) {
    await this.database.withUserTransaction(userId, (c) =>
      c.query(
        `SELECT public.delete_recurring_income_if_unused($1::uuid,$2::text)`,
        [id, reason?.trim() || null],
      ),
    );
  }
  async generateThroughMonth(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (c) => {
      const r = await c.query<{ generated: number }>(
        `SELECT public.generate_recurring_income_occurrences($1::date) AS generated`,
        [month],
      );
      return r.rows[0].generated;
    });
  }
  async listForMonth(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (c) => {
      const r = await c.query<RecurringOccurrenceRow>(
        `SELECT ${occurrenceColumns} FROM public.recurring_income_occurrences o LEFT JOIN public.income_sources s ON s.id=o.income_source_id AND s.user_id=o.user_id LEFT JOIN public.transactions t ON t.id=o.received_transaction_id AND t.user_id=o.user_id WHERE o.user_id=$1 AND o.period_month=$2::date ORDER BY o.expected_date ASC NULLS LAST,o.recurring_income_id ASC`,
        [userId, month],
      );
      return r.rows.map(mapRecurringOccurrence);
    });
  }
  async listForMonthPage(
    userId: string,
    month: string,
    query: PaginationQueryDto,
  ) {
    return this.database.withUserTransaction(userId, async (c) => {
      const offset = query.page * query.pageSize;
      const [count, result] = await Promise.all([
        c.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM public.recurring_income_occurrences
           WHERE user_id=$1 AND period_month=$2::date`,
          [userId, month],
        ),
        c.query<RecurringOccurrenceRow>(
          `SELECT ${occurrenceColumns} FROM public.recurring_income_occurrences o
           LEFT JOIN public.income_sources s ON s.id=o.income_source_id AND s.user_id=o.user_id
           LEFT JOIN public.transactions t ON t.id=o.received_transaction_id AND t.user_id=o.user_id
           WHERE o.user_id=$1 AND o.period_month=$2::date
           ORDER BY o.expected_date ASC NULLS LAST,o.recurring_income_id ASC,o.id ASC
           LIMIT $3 OFFSET $4`,
          [userId, month, query.pageSize, offset],
        ),
      ]);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapRecurringOccurrence),
      };
    });
  }
  async confirmReceipt(
    userId: string,
    id: string,
    input: {
      amountCents: number;
      receivedDate: string;
      destinationAccountId: string;
    },
  ) {
    return this.database.withUserTransaction(userId, async (c) => {
      const r = await c.query<{ transaction_id: string }>(
        `SELECT public.confirm_recurring_income_occurrence($1::uuid,$2::bigint,$3::date,$4::uuid) AS transaction_id`,
        [id, input.amountCents, input.receivedDate, input.destinationAccountId],
      );
      return r.rows[0].transaction_id;
    });
  }
  async undoReceipt(userId: string, id: string, reason?: string | null) {
    await this.database.withUserTransaction(userId, (c) =>
      c.query(
        `SELECT public.undo_recurring_income_receipt($1::uuid,$2::text)`,
        [id, reason?.trim() || null],
      ),
    );
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  CreateFixedBillDto,
  FixedBillUpdateDto,
  PayFixedBillDto,
} from './dto/fixed-bill.dto';
import {
  FixedBillOccurrenceRow,
  FixedBillRow,
  mapFixedBill,
  mapFixedBillOccurrence,
} from './mappers/fixed-bill.mapper';

const billColumns = `id,user_id,name,category_id,estimated_amount_cents,expected_day,is_active,starts_on,ends_on,created_at,updated_at,archived_at`;
const occurrenceColumns = `id,user_id,fixed_bill_id,period_month,reserved_amount_cents,actual_amount_cents,status,payment_transaction_id,paid_at,name_snapshot,category_id_snapshot,created_at,updated_at`;

@Injectable()
export class FixedBillsRepository {
  constructor(private readonly database: DatabaseService) {}

  async listAll(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<FixedBillRow>(
        `SELECT ${billColumns} FROM public.fixed_bills WHERE user_id=$1 ORDER BY starts_on DESC,created_at DESC`,
        [userId],
      );
      return result.rows.map(mapFixedBill);
    });
  }
  listPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM public.fixed_bills WHERE user_id=$1',
        [userId],
      );
      const result = await client.query<FixedBillRow>(
        `SELECT ${billColumns} FROM public.fixed_bills WHERE user_id=$1
         ORDER BY starts_on DESC,created_at DESC,id ASC LIMIT $2 OFFSET $3`,
        [userId, query.pageSize, offset],
      );
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapFixedBill),
      };
    });
  }
  async create(userId: string, input: CreateFixedBillDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const category = await client.query(
        `SELECT 1 FROM public.categories WHERE id=$1 AND user_id=$2`,
        [input.categoryId, userId],
      );
      if (!category.rowCount)
        throw new NotFoundException('A categoria não foi encontrada.');
      const result = await client.query<FixedBillRow>(
        `INSERT INTO public.fixed_bills(user_id,name,category_id,estimated_amount_cents,expected_day,is_active,starts_on,ends_on) VALUES($1,btrim($2),$3,$4::bigint,$5,$6,$7::date,$8::date) RETURNING ${billColumns}`,
        [
          userId,
          input.name,
          input.categoryId,
          input.estimatedAmountCents,
          input.expectedDay,
          input.isActive,
          input.startsOn,
          input.endsOn ?? null,
        ],
      );
      const created = mapFixedBill(result.rows[0]);
      await client.query(
        `INSERT INTO public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
         VALUES ($1, 'FIXED_BILL_CONFIG', $2, 'CREATE', '{}'::jsonb, $3::jsonb, $4)`,
        [userId, created.id, JSON.stringify(created), null],
      );
      return created;
    });
  }
  async update(
    userId: string,
    id: string,
    input: FixedBillUpdateDto,
    reason?: string | null,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<FixedBillRow>(
        `SELECT * FROM public.update_fixed_bill_configuration($1::uuid,$2::text,$3::uuid,$4::bigint,$5::smallint,$6::date,$7::date,$8::text)`,
        [
          id,
          input.name,
          input.categoryId,
          input.estimatedAmountCents,
          input.expectedDay,
          input.startsOn,
          input.endsOn ?? null,
          reason?.trim() || null,
        ],
      );
      return mapFixedBill(result.rows[0]);
    });
  }
  async deactivate(userId: string, id: string, reason?: string | null) {
    await this.database.withUserTransaction(userId, (client) =>
      client.query(`SELECT public.deactivate_fixed_bill($1::uuid,$2::text)`, [
        id,
        reason?.trim() || null,
      ]),
    );
  }
  async deleteIfUnused(userId: string, id: string, reason?: string | null) {
    await this.database.withUserTransaction(userId, (client) =>
      client.query(
        `SELECT public.delete_fixed_bill_if_unused($1::uuid,$2::text)`,
        [id, reason?.trim() || null],
      ),
    );
  }
  async generateForMonth(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<{ generated: number }>(
        `SELECT public.generate_fixed_bill_occurrences($1::date) AS generated`,
        [month],
      );
      return result.rows[0].generated;
    });
  }
  async listForMonth(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<FixedBillOccurrenceRow>(
        `SELECT ${occurrenceColumns} FROM public.fixed_bill_occurrences WHERE user_id=$1 AND period_month=$2::date ORDER BY created_at ASC`,
        [userId, month],
      );
      return result.rows.map(mapFixedBillOccurrence);
    });
  }
  async listForMonthPage(
    userId: string,
    month: string,
    query: PaginationQueryDto,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM public.fixed_bill_occurrences
           WHERE user_id=$1 AND period_month=$2::date`,
          [userId, month],
        ),
        client.query<FixedBillOccurrenceRow>(
          `SELECT ${occurrenceColumns} FROM public.fixed_bill_occurrences
           WHERE user_id=$1 AND period_month=$2::date
           ORDER BY created_at ASC,id ASC LIMIT $3 OFFSET $4`,
          [userId, month, query.pageSize, offset],
        ),
      ]);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapFixedBillOccurrence),
      };
    });
  }
  async pay(userId: string, occurrenceId: string, input: PayFixedBillDto) {
    await this.database.withUserTransaction(userId, (client) =>
      client.query(
        `SELECT public.pay_fixed_bill_occurrence($1::uuid,$2::bigint,$3::date,$4::uuid,$5::public.payment_method,$6::boolean)`,
        [
          occurrenceId,
          input.amountCents,
          input.paymentDate,
          input.sourceAccountId,
          input.paymentMethod,
          input.isEssential,
        ],
      ),
    );
  }
  async undoPayment(
    userId: string,
    occurrenceId: string,
    reason?: string | null,
  ) {
    await this.database.withUserTransaction(userId, (client) =>
      client.query(`SELECT public.undo_fixed_bill_payment($1::uuid,$2::text)`, [
        occurrenceId,
        reason?.trim() || null,
      ]),
    );
  }
}

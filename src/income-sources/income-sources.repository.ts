import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { CreateIncomeSourceDto } from './dto/create-income-source.dto';
import { UpdateIncomeSourceDto } from './dto/update-income-source.dto';
import {
  IncomeSourceRow,
  mapIncomeSource,
} from './mappers/income-source.mapper';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

const columns = 'id,user_id,name,is_active,created_at,updated_at,archived_at';

@Injectable()
export class IncomeSourcesRepository {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string, activeOnly: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<IncomeSourceRow>(
        `SELECT ${columns} FROM public.income_sources WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))
         ORDER BY is_active DESC,name ASC`,
        [userId, activeOnly],
      );
      return result.rows.map(mapIncomeSource);
    });
  }

  listPage(userId: string, query: PaginationQueryDto, activeOnly: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.income_sources WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))`,
        [userId, activeOnly],
      );
      const result = await client.query<IncomeSourceRow>(
        `SELECT ${columns} FROM public.income_sources WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))
         ORDER BY is_active DESC,name ASC,id ASC
         LIMIT $3 OFFSET $4`,
        [userId, activeOnly, query.pageSize, offset],
      );
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapIncomeSource),
      };
    });
  }

  create(userId: string, dto: CreateIncomeSourceDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<IncomeSourceRow>(
        `INSERT INTO public.income_sources (user_id,name) VALUES ($1,$2)
         RETURNING ${columns}`,
        [userId, dto.name.trim()],
      );
      return mapIncomeSource(result.rows[0]);
    });
  }

  update(userId: string, id: string, dto: UpdateIncomeSourceDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<IncomeSourceRow>(
        `UPDATE public.income_sources SET name = COALESCE($3,name)
         WHERE id = $1 AND user_id = $2 RETURNING ${columns}`,
        [id, userId, dto.name?.trim() ?? null],
      );
      if (!result.rows[0])
        throw new NotFoundException('Fonte de renda não encontrada.');
      return mapIncomeSource(result.rows[0]);
    });
  }

  async setActive(userId: string, id: string, active: boolean) {
    await this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query(
        `UPDATE public.income_sources SET is_active = $3,
          archived_at = CASE WHEN $3 THEN NULL ELSE statement_timestamp() END
         WHERE id = $1 AND user_id = $2 AND is_active = $4 RETURNING id`,
        [id, userId, active, !active],
      );
      if (!result.rows[0])
        throw new NotFoundException(
          'Fonte de renda não encontrada ou já está nesse estado.',
        );
    });
  }

  async deleteIfUnused(userId: string, id: string) {
    await this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query(
        'DELETE FROM public.income_sources WHERE id = $1 AND user_id = $2 RETURNING id',
        [id, userId],
      );
      if (!result.rows[0])
        throw new NotFoundException('Fonte de renda não encontrada.');
    });
  }
}

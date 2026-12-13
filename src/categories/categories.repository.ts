import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CategoryRow, mapCategory } from './mappers/category.mapper';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

const columns =
  'id,user_id,name,description,is_active,created_at,updated_at,archived_at';

@Injectable()
export class CategoriesRepository {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string, activeOnly: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<CategoryRow>(
        `SELECT ${columns} FROM public.categories WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))
         ORDER BY is_active DESC,name ASC`,
        [userId, activeOnly],
      );
      return result.rows.map(mapCategory);
    });
  }

  listPage(userId: string, query: PaginationQueryDto, activeOnly: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.categories WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))`,
        [userId, activeOnly],
      );
      const result = await client.query<CategoryRow>(
        `SELECT ${columns} FROM public.categories WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))
         ORDER BY is_active DESC,name ASC,id ASC
         LIMIT $3 OFFSET $4`,
        [userId, activeOnly, query.pageSize, offset],
      );
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapCategory),
      };
    });
  }

  create(userId: string, dto: CreateCategoryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<CategoryRow>(
        `INSERT INTO public.categories (user_id,name,description)
         VALUES ($1,$2,$3) RETURNING ${columns}`,
        [userId, dto.name.trim(), dto.description?.trim() || null],
      );
      return mapCategory(result.rows[0]);
    });
  }

  update(userId: string, id: string, dto: UpdateCategoryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<CategoryRow>(
        `UPDATE public.categories SET name = COALESCE($3,name),
          description = CASE WHEN $4 THEN $5 ELSE description END
         WHERE id = $1 AND user_id = $2 RETURNING ${columns}`,
        [
          id,
          userId,
          dto.name?.trim() ?? null,
          Object.hasOwn(dto, 'description'),
          dto.description?.trim() || null,
        ],
      );
      if (!result.rows[0])
        throw new NotFoundException('Categoria não encontrada.');
      return mapCategory(result.rows[0]);
    });
  }

  async setActive(userId: string, id: string, active: boolean) {
    await this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query(
        `UPDATE public.categories SET is_active = $3,
          archived_at = CASE WHEN $3 THEN NULL ELSE statement_timestamp() END
         WHERE id = $1 AND user_id = $2 AND is_active = $4 RETURNING id`,
        [id, userId, active, !active],
      );
      if (!result.rows[0])
        throw new NotFoundException(
          'Categoria não encontrada ou já está nesse estado.',
        );
    });
  }

  async deleteIfUnused(userId: string, id: string) {
    await this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query(
        'DELETE FROM public.categories WHERE id = $1 AND user_id = $2 RETURNING id',
        [id, userId],
      );
      if (!result.rows[0])
        throw new NotFoundException('Categoria não encontrada.');
    });
  }
}

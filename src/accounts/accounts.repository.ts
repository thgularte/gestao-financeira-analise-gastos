import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import {
  AccountRow,
  mapAccount,
  mapBalanceTransaction,
} from './mappers/account.mapper';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

const columns = `id,user_id,name,institution_name,account_type,initial_balance_cents,
  initial_balance_date,is_active,created_at,updated_at,archived_at`;

@Injectable()
export class AccountsRepository {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string, activeOnly: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<AccountRow>(
        `SELECT ${columns} FROM public.accounts WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))
         ORDER BY is_active DESC, created_at ASC`,
        [userId, activeOnly],
      );
      return result.rows.map(mapAccount);
    });
  }

  listPage(userId: string, query: PaginationQueryDto, activeOnly: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.accounts WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))`,
        [userId, activeOnly],
      );
      const result = await client.query<AccountRow>(
        `SELECT ${columns} FROM public.accounts WHERE user_id = $1
         AND ($2::boolean = false OR (is_active = true AND archived_at IS NULL))
         ORDER BY is_active DESC, created_at ASC, id ASC
         LIMIT $3 OFFSET $4`,
        [userId, activeOnly, query.pageSize, offset],
      );
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapAccount),
      };
    });
  }

  listBalanceTransactions(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query(
        `SELECT transaction_type,transaction_date,amount_cents,source_account_id,destination_account_id
         FROM public.transactions WHERE user_id = $1 AND cancelled_at IS NULL
         ORDER BY transaction_date ASC`,
        [userId],
      );
      return result.rows.map(mapBalanceTransaction);
    });
  }

  listBalanceTransactionsPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM public.transactions
           WHERE user_id=$1 AND cancelled_at IS NULL`,
          [userId],
        ),
        client.query<{
          transaction_type: string;
          transaction_date: string;
          amount_cents: string | number;
          source_account_id: string | null;
          destination_account_id: string | null;
        }>(
          `SELECT transaction_type,transaction_date,amount_cents,source_account_id,destination_account_id
           FROM public.transactions WHERE user_id=$1 AND cancelled_at IS NULL
           ORDER BY transaction_date ASC,created_at ASC,id ASC LIMIT $2 OFFSET $3`,
          [userId, query.pageSize, offset],
        ),
      ]);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapBalanceTransaction),
      };
    });
  }

  create(userId: string, dto: CreateAccountDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<AccountRow>(
        `INSERT INTO public.accounts
         (user_id,name,institution_name,account_type,initial_balance_cents,initial_balance_date)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${columns}`,
        [
          userId,
          dto.name.trim(),
          dto.institutionName?.trim() || null,
          dto.accountType,
          dto.initialBalanceCents,
          dto.initialBalanceDate,
        ],
      );
      return mapAccount(result.rows[0]);
    });
  }

  update(userId: string, id: string, dto: UpdateAccountDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<AccountRow>(
        `UPDATE public.accounts SET
           name = COALESCE($3,name),
           institution_name = CASE WHEN $4 THEN $5 ELSE institution_name END
         WHERE id = $1 AND user_id = $2 RETURNING ${columns}`,
        [
          id,
          userId,
          dto.name?.trim() ?? null,
          Object.hasOwn(dto, 'institutionName'),
          dto.institutionName?.trim() || null,
        ],
      );
      if (!result.rows[0]) throw new NotFoundException('Conta não encontrada.');
      return mapAccount(result.rows[0]);
    });
  }

  deleteIfUnused(userId: string, id: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owned = await client.query(
        'SELECT id FROM public.accounts WHERE id = $1 AND user_id = $2',
        [id, userId],
      );
      if (!owned.rows[0]) throw new NotFoundException('Conta não encontrada.');
      await client.query('SELECT public.delete_account_if_unused($1)', [id]);
    });
  }
}

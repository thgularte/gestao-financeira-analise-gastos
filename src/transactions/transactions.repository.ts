import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { safeBigintToNumber } from '../common/money/money';
import { CreateExpenseDto, CorrectExpenseDto } from './dto/create-expense.dto';
import { CreateIncomeDto, CorrectIncomeDto } from './dto/create-income.dto';
import {
  CreateTransferDto,
  CorrectTransferDto,
} from './dto/create-transfer.dto';
import { TransactionHistoryQueryDto } from './dto/transaction-queries.dto';
import {
  HistoryAccountRow,
  HistoryCategoryRow,
  HistoryRow,
  mapHistoryAccount,
  mapHistoryCategory,
  mapHistoryEntry,
  mapTransaction,
  TransactionRow,
} from './mappers/transaction.mapper';

const columns = `id, user_id, transaction_type, transaction_date, description,
  amount_cents, category_id, is_essential, payment_method, source_account_id,
  destination_account_id, income_source_id, work_project, notes, created_at,
  updated_at, cancelled_at`;

type OwnedTable =
  | 'accounts'
  | 'categories'
  | 'income_sources'
  | 'budget_periods'
  | 'reserves';

@Injectable()
export class TransactionsRepository {
  constructor(private readonly database: DatabaseService) {}

  async listForMonth(userId: string, month: string) {
    const result = await this.database.query<TransactionRow>(
      `SELECT ${columns} FROM public.transactions
       WHERE user_id = $1 AND cancelled_at IS NULL
         AND transaction_date >= $2::date
         AND transaction_date < ($2::date + INTERVAL '1 month')`,
      [userId, month],
    );
    return result.rows.map(mapTransaction);
  }

  async listAll(userId: string) {
    const result = await this.database.query<TransactionRow>(
      `SELECT ${columns} FROM public.transactions
       WHERE user_id = $1 AND cancelled_at IS NULL
       ORDER BY transaction_date DESC, created_at DESC`,
      [userId],
    );
    return result.rows.map(mapTransaction);
  }

  async listAllPage(userId: string, query: PaginationQueryDto) {
    const offset = query.page * query.pageSize;
    const [count, result] = await Promise.all([
      this.database.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.transactions
         WHERE user_id = $1 AND cancelled_at IS NULL`,
        [userId],
      ),
      this.database.query<TransactionRow>(
        `SELECT ${columns} FROM public.transactions
         WHERE user_id = $1 AND cancelled_at IS NULL
         ORDER BY transaction_date DESC, created_at DESC, id ASC
         LIMIT $2 OFFSET $3`,
        [userId, query.pageSize, offset],
      ),
    ]);
    return {
      entries: result.rows.map(mapTransaction),
      total: Number(count.rows[0].total),
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async history(userId: string, query: TransactionHistoryQueryDto) {
    const values: unknown[] = [userId, query.month];
    const where = [
      't.user_id = $1',
      't.transaction_date >= $2::date',
      "t.transaction_date < ($2::date + INTERVAL '1 month')",
    ];
    const addFilter = (sql: string, value: unknown) => {
      values.push(value);
      where.push(sql.replace('?', `$${values.length}`));
    };

    if (query.transactionType) {
      addFilter('t.transaction_type = ?', query.transactionType);
    }
    if (query.searchTerm?.trim()) {
      const escaped = query.searchTerm
        .trim()
        .replaceAll('\\', '\\\\')
        .replaceAll('%', '\\%')
        .replaceAll('_', '\\_');
      addFilter("t.description ILIKE ? ESCAPE E'\\\\'", `%${escaped}%`);
    }
    if (query.categoryId) addFilter('t.category_id = ?', query.categoryId);
    if (query.accountId) {
      values.push(query.accountId);
      const id = `$${values.length}`;
      where.push(
        `(t.source_account_id = ${id} OR t.destination_account_id = ${id})`,
      );
    }
    if (query.isEssential !== undefined) {
      addFilter('t.is_essential = ?', query.isEssential);
    }
    if (query.paymentMethod) {
      addFilter('t.payment_method = ?', query.paymentMethod);
    }

    const whereSql = where.join(' AND ');
    const offset = query.page * query.pageSize;
    if (!Number.isSafeInteger(offset)) {
      throw new RangeError('O deslocamento da página excede a faixa segura.');
    }

    const pageValues = [...values, query.pageSize, offset];
    const [rows, count, accounts, categories] = await Promise.all([
      this.database.query<HistoryRow>(
        `SELECT t.*,
          b.budget_period_id,
          r.reserve_id,
          r.amount_cents AS reserve_use_amount_cents,
          c.name AS category_name,
          source_account.name AS source_account_name,
          destination_account.name AS destination_account_name,
          income_source.name AS income_source_name
         FROM public.transactions t
         LEFT JOIN LATERAL (
           SELECT l.budget_period_id
           FROM public.budget_transaction_links l
           WHERE l.user_id = t.user_id AND l.transaction_id = t.id
             AND l.cancelled_at IS NULL
           LIMIT 1
         ) b ON true
         LEFT JOIN LATERAL (
           SELECT m.reserve_id, m.amount_cents
           FROM public.reserve_movements m
           WHERE m.user_id = t.user_id AND m.related_transaction_id = t.id
             AND m.movement_type = 'USE' AND m.cancelled_at IS NULL
           LIMIT 1
         ) r ON true
         LEFT JOIN public.categories c
           ON c.user_id = t.user_id AND c.id = t.category_id
         LEFT JOIN public.accounts source_account
           ON source_account.user_id = t.user_id AND source_account.id = t.source_account_id
         LEFT JOIN public.accounts destination_account
           ON destination_account.user_id = t.user_id AND destination_account.id = t.destination_account_id
         LEFT JOIN public.income_sources income_source
           ON income_source.user_id = t.user_id AND income_source.id = t.income_source_id
         WHERE ${whereSql}
         ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        pageValues,
      ),
      this.database.query<{ total: string | number }>(
        `SELECT count(*)::bigint AS total FROM public.transactions t WHERE ${whereSql}`,
        values,
      ),
      this.database.query<HistoryAccountRow>(
        `SELECT id, name, is_active, account_type FROM public.accounts WHERE user_id = $1`,
        [userId],
      ),
      this.database.query<HistoryCategoryRow>(
        `SELECT id, name, is_active FROM public.categories WHERE user_id = $1`,
        [userId],
      ),
    ]);

    return {
      entries: rows.rows.map(mapHistoryEntry),
      total: safeBigintToNumber(count.rows[0]?.total ?? '0', 'total'),
      page: query.page,
      pageSize: query.pageSize,
      accounts: accounts.rows.map(mapHistoryAccount),
      categories: categories.rows.map(mapHistoryCategory),
    };
  }

  async createExpense(userId: string, input: CreateExpenseDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      await this.assertOwned(
        client,
        userId,
        'accounts',
        [input.sourceAccountId],
        'Conta',
      );
      await this.assertOwned(
        client,
        userId,
        'categories',
        [input.categoryId],
        'Categoria',
      );
      if (input.budgetPeriodId) {
        await this.assertOwned(
          client,
          userId,
          'budget_periods',
          [input.budgetPeriodId],
          'Período do orçamento',
        );
      }
      if (input.reserveUse?.reserveId) {
        await this.assertOwned(
          client,
          userId,
          'reserves',
          [input.reserveUse.reserveId],
          'Reserva',
        );
      }
      const result = await client.query<TransactionRow>(
        `SELECT * FROM public.create_expense_with_budget(
          $1::date, $2::text, $3::bigint, $4::uuid, $5::boolean,
          $6::public.payment_method, $7::uuid, $8::text, $9::uuid,
          $10::bigint, $11::uuid
        )`,
        this.expenseArgs(input),
      );
      return mapTransaction(result.rows[0]);
    });
  }

  async createIncome(userId: string, input: CreateIncomeDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      await this.assertOwned(
        client,
        userId,
        'accounts',
        [input.destinationAccountId],
        'Conta de destino',
      );
      await this.assertOwned(
        client,
        userId,
        'income_sources',
        [input.incomeSourceId],
        'Fonte de receita',
      );
      const result = await client.query<TransactionRow>(
        `INSERT INTO public.transactions (
          user_id, transaction_type, transaction_date, description,
          amount_cents, destination_account_id, income_source_id,
          work_project, notes
        ) VALUES ($1, 'INCOME', $2::date, btrim($3), $4::bigint,
          $5::uuid, $6::uuid, nullif(btrim($7), ''), nullif(btrim($8), ''))
        RETURNING ${columns}`,
        [
          userId,
          input.transactionDate,
          input.description,
          input.amountCents,
          input.destinationAccountId,
          input.incomeSourceId,
          input.workProject ?? null,
          input.notes ?? null,
        ],
      );
      const created = mapTransaction(result.rows[0]);
      await client.query(
        `INSERT INTO public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
         VALUES ($1, 'INCOME', $2, 'CREATE', '{}'::jsonb, $3::jsonb, $4)`,
        [userId, created.id, JSON.stringify(created), null],
      );
      return created;
    });
  }

  async createTransfer(userId: string, input: CreateTransferDto) {
    this.assertDifferentAccounts(
      input.sourceAccountId,
      input.destinationAccountId,
    );
    return this.database.withUserTransaction(userId, async (client) => {
      await this.assertOwned(
        client,
        userId,
        'accounts',
        [input.sourceAccountId, input.destinationAccountId],
        'Conta',
      );
      const result = await client.query<TransactionRow>(
        `INSERT INTO public.transactions (
          user_id, transaction_type, transaction_date, description,
          amount_cents, source_account_id, destination_account_id
        ) VALUES ($1, 'TRANSFER', $2::date, btrim($3), $4::bigint, $5::uuid, $6::uuid)
        RETURNING ${columns}`,
        [
          userId,
          input.transactionDate,
          input.description,
          input.amountCents,
          input.sourceAccountId,
          input.destinationAccountId,
        ],
      );
      const created = mapTransaction(result.rows[0]);
      await client.query(
        `INSERT INTO public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
         VALUES ($1, 'TRANSFER', $2, 'CREATE', '{}'::jsonb, $3::jsonb, $4)`,
        [userId, created.id, JSON.stringify(created), null],
      );
      return created;
    });
  }

  async correctExpense(userId: string, id: string, input: CorrectExpenseDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      await this.assertOwned(
        client,
        userId,
        'accounts',
        [input.sourceAccountId],
        'Conta',
      );
      await this.assertOwned(
        client,
        userId,
        'categories',
        [input.categoryId],
        'Categoria',
      );
      if (input.budgetPeriodId) {
        await this.assertOwned(
          client,
          userId,
          'budget_periods',
          [input.budgetPeriodId],
          'Período do orçamento',
        );
      }
      if (input.reserveUse?.reserveId) {
        await this.assertOwned(
          client,
          userId,
          'reserves',
          [input.reserveUse.reserveId],
          'Reserva',
        );
      }
      const result = await client.query<TransactionRow>(
        `SELECT * FROM public.correct_expense(
          $1::uuid, $2::date, $3::text, $4::bigint, $5::uuid,
          $6::boolean, $7::public.payment_method, $8::uuid, $9::text,
          $10::uuid, $11::uuid, $12::bigint, $13::text
        )`,
        [
          id,
          input.transactionDate,
          input.description,
          input.amountCents,
          input.categoryId,
          input.isEssential,
          input.paymentMethod,
          input.sourceAccountId,
          input.notes ?? null,
          input.budgetPeriodId ?? null,
          input.reserveUse?.reserveId ?? null,
          input.reserveUse?.reserveUseCents ?? null,
          input.reason ?? null,
        ],
      );
      return mapTransaction(result.rows[0]);
    });
  }

  async correctIncome(userId: string, id: string, input: CorrectIncomeDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      await this.assertOwned(
        client,
        userId,
        'accounts',
        [input.destinationAccountId],
        'Conta de destino',
      );
      await this.assertOwned(
        client,
        userId,
        'income_sources',
        [input.incomeSourceId],
        'Fonte de receita',
      );
      const result = await client.query<TransactionRow>(
        `SELECT * FROM public.correct_income(
          $1::uuid, $2::date, $3::text, $4::bigint, $5::uuid,
          $6::uuid, $7::text, $8::text, $9::text
        )`,
        [
          id,
          input.transactionDate,
          input.description,
          input.amountCents,
          input.destinationAccountId,
          input.incomeSourceId,
          input.workProject ?? null,
          input.notes ?? null,
          input.reason ?? null,
        ],
      );
      return mapTransaction(result.rows[0]);
    });
  }

  async correctTransfer(userId: string, id: string, input: CorrectTransferDto) {
    this.assertDifferentAccounts(
      input.sourceAccountId,
      input.destinationAccountId,
    );
    return this.database.withUserTransaction(userId, async (client) => {
      await this.assertOwned(
        client,
        userId,
        'accounts',
        [input.sourceAccountId, input.destinationAccountId],
        'Conta',
      );
      const result = await client.query<TransactionRow>(
        `SELECT * FROM public.correct_transfer(
          $1::uuid, $2::date, $3::text, $4::bigint, $5::uuid, $6::uuid, $7::text
        )`,
        [
          id,
          input.transactionDate,
          input.description,
          input.amountCents,
          input.sourceAccountId,
          input.destinationAccountId,
          input.reason ?? null,
        ],
      );
      return mapTransaction(result.rows[0]);
    });
  }

  async cancel(
    userId: string,
    id: string,
    kind: 'expense' | 'income' | 'transfer',
    reason?: string | null,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<TransactionRow>(
        `SELECT * FROM public.cancel_${kind}($1::uuid, $2::text)`,
        [id, reason ?? null],
      );
      return mapTransaction(result.rows[0]);
    });
  }

  private expenseArgs(input: CreateExpenseDto) {
    return [
      input.transactionDate,
      input.description,
      input.amountCents,
      input.categoryId,
      input.isEssential,
      input.paymentMethod,
      input.sourceAccountId,
      input.notes ?? null,
      input.reserveUse?.reserveId ?? null,
      input.reserveUse?.reserveUseCents ?? null,
      input.budgetPeriodId ?? null,
    ];
  }

  private async assertOwned(
    client: PoolClient,
    userId: string,
    table: OwnedTable,
    ids: string[],
    label: string,
  ) {
    const uniqueIds = [...new Set(ids)];
    const result = await client.query<{ id: string }>(
      `SELECT id FROM public.${table} WHERE user_id = $1 AND id = ANY($2::uuid[])`,
      [userId, uniqueIds],
    );
    if (result.rows.length !== uniqueIds.length) {
      throw new NotFoundException(`${label} não encontrada.`);
    }
  }

  private assertDifferentAccounts(sourceId: string, destinationId: string) {
    if (sourceId === destinationId) {
      throw new BadRequestException(
        'As contas de origem e destino devem ser diferentes.',
      );
    }
  }
}

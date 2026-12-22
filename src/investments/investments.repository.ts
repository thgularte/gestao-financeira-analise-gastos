import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  InvestmentCreateDto,
  InvestmentMetadataDto,
  CreateValuationDto,
  CreateInvestmentMovementDto,
  CorrectInvestmentMovementDto,
  UpdateValuationDto,
} from './dto/investment.dto';
import {
  InvestmentRow,
  InvestmentTransactionRow,
  mapInvestment,
  mapInvestmentTransaction,
  mapValuation,
  ValuationRow,
} from '../reserves/mappers/reserve.mapper';

const investmentColumns =
  'id,user_id,account_id,name,description,is_active,created_at,updated_at,archived_at';
const valuationColumns =
  'id,user_id,investment_id,valuation_date,observed_balance_cents,notes,created_at,cancelled_at';
const transactionColumns =
  'id,user_id,transaction_type,transaction_date,description,amount_cents,category_id,is_essential,payment_method,source_account_id,destination_account_id,notes,created_at,updated_at,income_source_id,work_project,cancelled_at';

@Injectable()
export class InvestmentsRepository {
  constructor(private readonly database: DatabaseService) {}

  listActive(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<InvestmentRow>(
        `SELECT ${investmentColumns} FROM public.investments WHERE user_id=$1 AND is_active=true AND archived_at IS NULL ORDER BY created_at DESC`,
        [userId],
      );
      return r.rows.map(mapInvestment);
    });
  }

  listPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const count = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.investments
         WHERE user_id=$1 AND is_active=true AND archived_at IS NULL`,
        [userId],
      );
      const result = await client.query<InvestmentRow>(
        `SELECT ${investmentColumns} FROM public.investments
         WHERE user_id=$1 AND is_active=true AND archived_at IS NULL
         ORDER BY created_at DESC,id ASC LIMIT $2 OFFSET $3`,
        [userId, query.pageSize, offset],
      );
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapInvestment),
      };
    });
  }

  create(userId: string, dto: InvestmentCreateDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<InvestmentRow>(
        `INSERT INTO public.investments(user_id,account_id,name,description) VALUES($1,$2,btrim($3),nullif(btrim($4),'')) RETURNING ${investmentColumns}`,
        [userId, dto.accountId, dto.name, dto.description ?? null],
      );
      return mapInvestment(r.rows[0]);
    });
  }

  update(userId: string, id: string, dto: InvestmentMetadataDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<InvestmentRow>(
        `UPDATE public.investments SET name=btrim($3),description=nullif(btrim($4),'') WHERE id=$1 AND user_id=$2 RETURNING ${investmentColumns}`,
        [id, userId, dto.name, dto.description ?? null],
      );
      if (!r.rows[0])
        throw new NotFoundException('Investimento não encontrado.');
      return mapInvestment(r.rows[0]);
    });
  }

  deleteIfUnused(userId: string, id: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owned = await client.query(
        'SELECT id FROM public.investments WHERE id=$1 AND user_id=$2',
        [id, userId],
      );
      if (!owned.rowCount)
        throw new NotFoundException('Investimento não encontrado.');
      await client.query(
        'SELECT public.delete_investment_if_unused($1::uuid)',
        [id],
      );
    });
  }

  listValuations(userId: string, investmentId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owner = await client.query(
        'SELECT id FROM public.investments WHERE user_id=$1 AND id=$2',
        [userId, investmentId],
      );
      if (!owner.rowCount)
        throw new NotFoundException('Investimento não encontrado.');
      const r = await client.query<ValuationRow>(
        `SELECT ${valuationColumns} FROM public.investment_valuations WHERE user_id=$1 AND investment_id=$2 AND cancelled_at IS NULL ORDER BY valuation_date DESC,created_at DESC`,
        [userId, investmentId],
      );
      return r.rows.map(mapValuation);
    });
  }

  listValuationsPage(
    userId: string,
    investmentId: string,
    query: PaginationQueryDto,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owner = await client.query(
        'SELECT id FROM public.investments WHERE user_id=$1 AND id=$2',
        [userId, investmentId],
      );
      if (!owner.rowCount)
        throw new NotFoundException('Investimento não encontrado.');
      const offset = query.page * query.pageSize;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM public.investment_valuations
           WHERE user_id=$1 AND investment_id=$2 AND cancelled_at IS NULL`,
          [userId, investmentId],
        ),
        client.query<ValuationRow>(
          `SELECT ${valuationColumns} FROM public.investment_valuations
           WHERE user_id=$1 AND investment_id=$2 AND cancelled_at IS NULL
           ORDER BY valuation_date DESC,created_at DESC,id ASC
           LIMIT $3 OFFSET $4`,
          [userId, investmentId, query.pageSize, offset],
        ),
      ]);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapValuation),
      };
    });
  }

  listActiveValuations(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<ValuationRow>(
        `SELECT ${valuationColumns} FROM public.investment_valuations WHERE user_id=$1 AND cancelled_at IS NULL ORDER BY valuation_date DESC,created_at DESC`,
        [userId],
      );
      return r.rows.map(mapValuation);
    });
  }

  listActiveValuationsPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM public.investment_valuations
           WHERE user_id=$1 AND cancelled_at IS NULL`,
          [userId],
        ),
        client.query<ValuationRow>(
          `SELECT ${valuationColumns} FROM public.investment_valuations
           WHERE user_id=$1 AND cancelled_at IS NULL
           ORDER BY valuation_date DESC,created_at DESC,id ASC
           LIMIT $2 OFFSET $3`,
          [userId, query.pageSize, offset],
        ),
      ]);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapValuation),
      };
    });
  }

  listActiveMovements(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<InvestmentTransactionRow>(
        `SELECT ${transactionColumns} FROM public.transactions WHERE user_id=$1 AND transaction_type='INVESTMENT_TRANSFER' AND cancelled_at IS NULL ORDER BY transaction_date DESC,created_at DESC`,
        [userId],
      );
      return r.rows.map(mapInvestmentTransaction);
    });
  }

  listActiveMovementsPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM public.transactions
           WHERE user_id=$1 AND transaction_type='INVESTMENT_TRANSFER' AND cancelled_at IS NULL`,
          [userId],
        ),
        client.query<InvestmentTransactionRow>(
          `SELECT ${transactionColumns} FROM public.transactions
           WHERE user_id=$1 AND transaction_type='INVESTMENT_TRANSFER' AND cancelled_at IS NULL
           ORDER BY transaction_date DESC,created_at DESC,id DESC LIMIT $2 OFFSET $3`,
          [userId, query.pageSize, offset],
        ),
      ]);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapInvestmentTransaction),
      };
    });
  }

  createValuation(
    userId: string,
    investmentId: string,
    dto: CreateValuationDto,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owner = await client.query(
        'SELECT id FROM public.investments WHERE user_id=$1 AND id=$2',
        [userId, investmentId],
      );
      if (!owner.rowCount)
        throw new NotFoundException('Investimento não encontrado.');
      const r = await client.query<ValuationRow>(
        `INSERT INTO public.investment_valuations(user_id,investment_id,valuation_date,observed_balance_cents,notes) VALUES($1,$2,$3::date,$4::bigint,$5) RETURNING ${valuationColumns}`,
        [
          userId,
          investmentId,
          dto.valuationDate,
          dto.observedBalanceCents,
          dto.notes ?? null,
        ],
      );
      const created = mapValuation(r.rows[0]);
      await client.query(
        `INSERT INTO public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
         VALUES ($1, 'INVESTMENT_VALUATION', $2, 'CREATE', '{}'::jsonb, $3::jsonb, $4)`,
        [userId, created.id, JSON.stringify(created), null],
      );
      return created;
    });
  }

  updateValuation(userId: string, id: string, dto: UpdateValuationDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<ValuationRow>(
        `SELECT * FROM public.update_investment_valuation($1::uuid,$2::date,$3::bigint,$4::text,$5::text)`,
        [
          id,
          dto.valuationDate,
          dto.observedBalanceCents,
          dto.notes ?? null,
          dto.reason ?? null,
        ],
      );
      return mapValuation(r.rows[0]);
    });
  }

  deleteValuation(userId: string, id: string, reason?: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        'SELECT public.delete_investment_valuation($1::uuid,$2::text)',
        [id, reason ?? null],
      );
    });
  }

  createMovement(userId: string, dto: CreateInvestmentMovementDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<InvestmentTransactionRow>(
        `INSERT INTO public.transactions(user_id,transaction_type,transaction_date,description,amount_cents,source_account_id,destination_account_id) VALUES($1,'INVESTMENT_TRANSFER',$2::date,btrim($3),$4::bigint,$5,$6) RETURNING ${transactionColumns}`,
        [
          userId,
          dto.transactionDate,
          dto.description,
          dto.amountCents,
          dto.sourceAccountId,
          dto.destinationAccountId,
        ],
      );
      const created = mapInvestmentTransaction(r.rows[0]);
      await client.query(
        `INSERT INTO public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
         VALUES ($1, 'INVESTMENT_MOVEMENT', $2, 'CREATE', '{}'::jsonb, $3::jsonb, $4)`,
        [userId, created.id, JSON.stringify(created), null],
      );
      return created;
    });
  }

  correctMovement(
    userId: string,
    id: string,
    dto: CorrectInvestmentMovementDto,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<InvestmentTransactionRow>(
        `SELECT * FROM public.correct_investment_movement($1::uuid,$2::date,$3::text,$4::bigint,$5::uuid,$6::uuid,$7::text)`,
        [
          id,
          dto.transactionDate,
          dto.description,
          dto.amountCents,
          dto.sourceAccountId,
          dto.destinationAccountId,
          dto.reason ?? null,
        ],
      );
      return mapInvestmentTransaction(r.rows[0]);
    });
  }

  cancelMovement(userId: string, id: string, reason?: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        'SELECT public.cancel_investment_movement($1::uuid,$2::text)',
        [id, reason ?? null],
      );
    });
  }
}

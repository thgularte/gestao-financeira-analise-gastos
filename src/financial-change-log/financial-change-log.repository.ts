import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { safeBigintToNumber } from '../common/money/money';
import { FinancialChangeLogQueryDto } from './dto/financial-change-log-query.dto';

type ChangeLogRow = {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  before_data: unknown;
  after_data: unknown;
  reason: string | null;
  created_at: Date | string;
};

@Injectable()
export class FinancialChangeLogRepository {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string, query: FinancialChangeLogQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const filters = ['user_id=$1'];
      const parameters: unknown[] = [userId];
      if (query.entityType !== undefined) {
        parameters.push(query.entityType);
        filters.push(`entity_type=$${parameters.length}`);
      }
      if (query.entityId !== undefined) {
        parameters.push(query.entityId);
        filters.push(`entity_id=$${parameters.length}`);
      }
      const where = filters.join(' AND ');
      const count = await client.query<{ total: string | number }>(
        `SELECT count(*)::bigint AS total FROM public.financial_change_log WHERE ${where}`,
        parameters,
      );
      const offset = query.page * query.pageSize;
      if (!Number.isSafeInteger(offset))
        throw new UnprocessableEntityException(
          'O deslocamento de paginação excede a faixa segura.',
        );
      const rows = await client.query<ChangeLogRow>(
        `SELECT id,entity_type,entity_id,action,before_data,after_data,reason,created_at
         FROM public.financial_change_log WHERE ${where}
         ORDER BY created_at DESC,id DESC LIMIT $${parameters.length + 1} OFFSET $${parameters.length + 2}`,
        [...parameters, query.pageSize, offset],
      );
      return {
        entries: rows.rows.map((row) => ({
          id: row.id,
          entityType: row.entity_type,
          entityId: row.entity_id,
          action: row.action,
          beforeData: row.before_data,
          afterData: row.after_data,
          reason: row.reason,
          createdAt: new Date(row.created_at).toISOString(),
        })),
        total: safeChangeLogCount(count.rows[0].total),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }
}

function safeChangeLogCount(value: unknown) {
  try {
    return safeBigintToNumber(value, 'total');
  } catch {
    throw new UnprocessableEntityException(
      'O total do histórico excede a faixa segura.',
    );
  }
}

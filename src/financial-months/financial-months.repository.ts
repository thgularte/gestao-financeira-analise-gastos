import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { safeBigintToNumber } from '../common/money/money';

@Injectable()
export class FinancialMonthsRepository {
  constructor(private readonly database: DatabaseService) {}

  async bootstrapThrough(userId: string, month: string): Promise<number> {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<{ initialized: number }>(
        `SELECT public.bootstrap_financial_month($1::date) AS initialized`,
        [month],
      );
      return safeBigintToNumber(result.rows[0].initialized, 'initialized');
    });
  }
}

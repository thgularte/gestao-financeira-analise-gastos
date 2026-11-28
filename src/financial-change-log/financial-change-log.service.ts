import { Injectable } from '@nestjs/common';
import { FinancialChangeLogQueryDto } from './dto/financial-change-log-query.dto';
import { FinancialChangeLogRepository } from './financial-change-log.repository';

@Injectable()
export class FinancialChangeLogService {
  constructor(private readonly repository: FinancialChangeLogRepository) {}
  list(userId: string, query: FinancialChangeLogQueryDto) {
    return this.repository.list(userId, query);
  }
}

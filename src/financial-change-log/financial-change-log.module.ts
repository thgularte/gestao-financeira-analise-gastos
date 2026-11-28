import { Module } from '@nestjs/common';
import { FinancialChangeLogController } from './financial-change-log.controller';
import { FinancialChangeLogRepository } from './financial-change-log.repository';
import { FinancialChangeLogService } from './financial-change-log.service';

@Module({
  controllers: [FinancialChangeLogController],
  providers: [FinancialChangeLogRepository, FinancialChangeLogService],
})
export class FinancialChangeLogModule {}

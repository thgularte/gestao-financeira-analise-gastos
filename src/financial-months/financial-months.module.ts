import { Module } from '@nestjs/common';
import { FinancialMonthsController } from './financial-months.controller';
import { FinancialMonthsRepository } from './financial-months.repository';
import { FinancialMonthsService } from './financial-months.service';

@Module({
  controllers: [FinancialMonthsController],
  providers: [FinancialMonthsRepository, FinancialMonthsService],
})
export class FinancialMonthsModule {}

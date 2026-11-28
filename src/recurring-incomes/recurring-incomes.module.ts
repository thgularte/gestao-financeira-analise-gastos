import { Module } from '@nestjs/common';
import {
  RecurringIncomesController,
  RecurringIncomeOccurrencesController,
} from './recurring-incomes.controller';
import { RecurringIncomesRepository } from './recurring-incomes.repository';
import { RecurringIncomesService } from './recurring-incomes.service';

@Module({
  controllers: [
    RecurringIncomesController,
    RecurringIncomeOccurrencesController,
  ],
  providers: [RecurringIncomesRepository, RecurringIncomesService],
})
export class RecurringIncomesModule {}

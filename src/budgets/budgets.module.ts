import { Module } from '@nestjs/common';
import { BudgetPeriodsController } from './budget-periods.controller';
import { BudgetsController } from './budgets.controller';
import { BudgetsRepository } from './budgets.repository';
import { BudgetsService } from './budgets.service';

@Module({
  controllers: [BudgetsController, BudgetPeriodsController],
  providers: [BudgetsRepository, BudgetsService],
})
export class BudgetsModule {}

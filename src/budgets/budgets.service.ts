import { Injectable } from '@nestjs/common';
import { CreateBudgetDto } from './dto/budget.dto';
import { BudgetsRepository } from './budgets.repository';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Injectable()
export class BudgetsService {
  constructor(private readonly budgets: BudgetsRepository) {}

  listAll(userId: string) {
    return this.budgets.listAll(userId);
  }

  listPage(userId: string, query: PaginationQueryDto) {
    return this.budgets.listPage(userId, query);
  }

  create(userId: string, input: CreateBudgetDto) {
    return this.budgets.create(userId, input);
  }

  generateForMonth(userId: string, month: string) {
    return this.budgets.generateForMonth(userId, month);
  }

  listPeriodsForMonth(userId: string, month: string) {
    return this.budgets.listForMonth(userId, month);
  }

  listChoicesForMonth(userId: string, month: string) {
    return this.budgets.listChoicesForMonth(userId, month);
  }

  listUsageForMonth(userId: string, month: string) {
    return this.budgets.listUsageForMonth(userId, month);
  }
}

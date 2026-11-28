import { Injectable } from '@nestjs/common';
import { DashboardRepository } from './dashboard.repository';

@Injectable()
export class DashboardService {
  constructor(private readonly repository: DashboardRepository) {}
  summary(userId: string, month: string) {
    return this.repository.getSummary(userId, month);
  }
  commitments(userId: string, month: string) {
    return this.repository.getCommitments(userId, month);
  }
  categorySpending(userId: string, month: string) {
    return this.repository.getCategorySpending(userId, month);
  }
  cardInstallments(userId: string, month: string) {
    return this.repository.getCardInstallments(userId, month);
  }
  nextMonth(userId: string, month: string) {
    return this.repository.getNextMonthProjection(userId, month);
  }
}

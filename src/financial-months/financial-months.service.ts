import { Injectable } from '@nestjs/common';
import { FinancialMonthsRepository } from './financial-months.repository';

@Injectable()
export class FinancialMonthsService {
  constructor(private readonly financialMonths: FinancialMonthsRepository) {}

  bootstrapThrough(userId: string, month: string) {
    return this.financialMonths.bootstrapThrough(userId, month);
  }
}

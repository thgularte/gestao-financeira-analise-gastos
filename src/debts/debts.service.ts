import { Injectable } from '@nestjs/common';
import { DebtsRepository } from './debts.repository';
import { CreateDebtDto, RecordDebtPaymentDto } from './dto/debt.dto';

@Injectable()
export class DebtsService {
  constructor(private readonly repository: DebtsRepository) {}
  list(userId: string) {
    return this.repository.list(userId);
  }
  create(userId: string, dto: CreateDebtDto) {
    return this.repository.create(userId, dto);
  }
  pay(userId: string, id: string, dto: RecordDebtPaymentDto) {
    return this.repository.pay(userId, id, dto);
  }
  undo(userId: string, paymentId: string, reason?: string | null) {
    return this.repository.undo(userId, paymentId, reason);
  }
}

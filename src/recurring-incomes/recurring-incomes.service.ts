import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateRecurringIncomeDto } from './dto/recurring-income.dto';
import { RecurringIncomesRepository } from './recurring-incomes.repository';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Injectable()
export class RecurringIncomesService {
  constructor(private readonly repository: RecurringIncomesRepository) {}
  listAll(uid: string) {
    return this.repository.listAll(uid);
  }
  listPage(uid: string, query: PaginationQueryDto) {
    return this.repository.listPage(uid, query);
  }
  create(uid: string, dto: CreateRecurringIncomeDto) {
    this.validateEnd(dto);
    return this.repository.create(uid, dto);
  }
  update(
    uid: string,
    id: string,
    dto: CreateRecurringIncomeDto,
    reason?: string | null,
  ) {
    this.validateEnd(dto);
    return this.repository.update(uid, id, dto, reason);
  }
  deactivate(uid: string, id: string, reason?: string | null) {
    return this.repository.deactivate(uid, id, reason);
  }
  deleteIfUnused(uid: string, id: string, reason?: string | null) {
    return this.repository.deleteIfUnused(uid, id, reason);
  }
  generate(uid: string, month: string) {
    return this.repository.generateThroughMonth(uid, month);
  }
  listForMonth(uid: string, month: string) {
    return this.repository.listForMonth(uid, month);
  }
  listForMonthPage(uid: string, month: string, query: PaginationQueryDto) {
    return this.repository.listForMonthPage(uid, month, query);
  }
  confirmReceipt(
    uid: string,
    id: string,
    dto: {
      amountCents: number;
      receivedDate: string;
      destinationAccountId: string;
    },
  ) {
    return this.repository.confirmReceipt(uid, id, dto);
  }
  undoReceipt(uid: string, id: string, reason?: string | null) {
    return this.repository.undoReceipt(uid, id, reason);
  }
  private validateEnd(dto: CreateRecurringIncomeDto) {
    if (dto.endsOn && dto.endsOn < dto.startsOn)
      throw new BadRequestException('endsOn não pode anteceder startsOn.');
  }
}

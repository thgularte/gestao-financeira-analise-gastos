import { BadRequestException, Injectable } from '@nestjs/common';
import { FixedBillsRepository } from './fixed-bills.repository';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  CreateFixedBillDto,
  FixedBillUpdateDto,
  PayFixedBillDto,
} from './dto/fixed-bill.dto';

@Injectable()
export class FixedBillsService {
  constructor(private readonly repository: FixedBillsRepository) {}
  listAll(userId: string) {
    return this.repository.listAll(userId);
  }
  listPage(userId: string, query: PaginationQueryDto) {
    return this.repository.listPage(userId, query);
  }
  create(userId: string, input: CreateFixedBillDto) {
    this.validateEnd(input);
    return this.repository.create(userId, input);
  }
  update(
    userId: string,
    id: string,
    input: FixedBillUpdateDto,
    reason?: string | null,
  ) {
    this.validateEnd(input);
    return this.repository.update(userId, id, input, reason);
  }
  deactivate(userId: string, id: string, reason?: string | null) {
    return this.repository.deactivate(userId, id, reason);
  }
  deleteIfUnused(userId: string, id: string, reason?: string | null) {
    return this.repository.deleteIfUnused(userId, id, reason);
  }
  generateForMonth(userId: string, month: string) {
    return this.repository.generateForMonth(userId, month);
  }
  listForMonth(userId: string, month: string) {
    return this.repository.listForMonth(userId, month);
  }
  listForMonthPage(userId: string, month: string, query: PaginationQueryDto) {
    return this.repository.listForMonthPage(userId, month, query);
  }
  pay(userId: string, id: string, input: PayFixedBillDto) {
    return this.repository.pay(userId, id, input);
  }
  undoPayment(userId: string, id: string, reason?: string | null) {
    return this.repository.undoPayment(userId, id, reason);
  }
  private validateEnd(input: Pick<CreateFixedBillDto, 'startsOn' | 'endsOn'>) {
    if (input.endsOn && input.endsOn < input.startsOn)
      throw new BadRequestException('endsOn não pode anteceder startsOn.');
  }
}

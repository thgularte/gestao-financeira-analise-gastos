import { Injectable } from '@nestjs/common';
import { LoansRepository } from './loans.repository';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateLoanDto, RecordLoanRepaymentDto } from './dto/loan.dto';

@Injectable()
export class LoansService {
  constructor(private readonly repository: LoansRepository) {}
  list(userId: string) {
    return this.repository.list(userId);
  }
  listPage(userId: string, query: PaginationQueryDto) {
    return this.repository.listPage(userId, query);
  }
  create(userId: string, dto: CreateLoanDto) {
    return this.repository.create(userId, dto);
  }
  repay(userId: string, id: string, dto: RecordLoanRepaymentDto) {
    return this.repository.repay(userId, id, dto);
  }
  undo(userId: string, repaymentId: string, reason?: string | null) {
    return this.repository.undo(userId, repaymentId, reason);
  }
}

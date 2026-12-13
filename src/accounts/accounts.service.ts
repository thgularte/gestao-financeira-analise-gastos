import { Injectable } from '@nestjs/common';
import { AccountsRepository } from './accounts.repository';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Injectable()
export class AccountsService {
  constructor(private readonly repository: AccountsRepository) {}

  list(userId: string, activeOnly: boolean) {
    return this.repository.list(userId, activeOnly);
  }

  listPage(userId: string, query: PaginationQueryDto, activeOnly: boolean) {
    return this.repository.listPage(userId, query, activeOnly);
  }

  listBalanceTransactions(userId: string) {
    return this.repository.listBalanceTransactions(userId);
  }

  listBalanceTransactionsPage(userId: string, query: PaginationQueryDto) {
    return this.repository.listBalanceTransactionsPage(userId, query);
  }

  create(userId: string, dto: CreateAccountDto) {
    return this.repository.create(userId, dto);
  }

  update(userId: string, id: string, dto: UpdateAccountDto) {
    return this.repository.update(userId, id, dto);
  }

  deleteIfUnused(userId: string, id: string) {
    return this.repository.deleteIfUnused(userId, id);
  }
}

import { Injectable } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CancelTransactionDto } from './dto/cancel-transaction.dto';
import { CreateExpenseDto, CorrectExpenseDto } from './dto/create-expense.dto';
import { CreateIncomeDto, CorrectIncomeDto } from './dto/create-income.dto';
import {
  CreateTransferDto,
  CorrectTransferDto,
} from './dto/create-transfer.dto';
import { TransactionHistoryQueryDto } from './dto/transaction-queries.dto';
import { TransactionsRepository } from './transactions.repository';

@Injectable()
export class TransactionsService {
  constructor(private readonly transactions: TransactionsRepository) {}

  listForMonth(userId: string, month: string) {
    return this.transactions.listForMonth(userId, month);
  }

  listAll(userId: string) {
    return this.transactions.listAll(userId);
  }

  listAllPage(userId: string, query: PaginationQueryDto) {
    return this.transactions.listAllPage(userId, query);
  }

  history(userId: string, query: TransactionHistoryQueryDto) {
    return this.transactions.history(userId, query);
  }

  createExpense(userId: string, input: CreateExpenseDto) {
    return this.transactions.createExpense(userId, input);
  }

  createIncome(userId: string, input: CreateIncomeDto) {
    return this.transactions.createIncome(userId, input);
  }

  createTransfer(userId: string, input: CreateTransferDto) {
    return this.transactions.createTransfer(userId, input);
  }

  correctExpense(userId: string, id: string, input: CorrectExpenseDto) {
    return this.transactions.correctExpense(userId, id, input);
  }

  cancelExpense(userId: string, id: string, input: CancelTransactionDto) {
    return this.transactions.cancel(userId, id, 'expense', input.reason);
  }

  correctIncome(userId: string, id: string, input: CorrectIncomeDto) {
    return this.transactions.correctIncome(userId, id, input);
  }

  cancelIncome(userId: string, id: string, input: CancelTransactionDto) {
    return this.transactions.cancel(userId, id, 'income', input.reason);
  }

  correctTransfer(userId: string, id: string, input: CorrectTransferDto) {
    return this.transactions.correctTransfer(userId, id, input);
  }

  cancelTransfer(userId: string, id: string, input: CancelTransactionDto) {
    return this.transactions.cancel(userId, id, 'transfer', input.reason);
  }
}

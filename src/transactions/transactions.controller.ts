import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { CancelTransactionDto } from './dto/cancel-transaction.dto';
import { CreateExpenseDto, CorrectExpenseDto } from './dto/create-expense.dto';
import { CreateIncomeDto, CorrectIncomeDto } from './dto/create-income.dto';
import {
  CreateTransferDto,
  CorrectTransferDto,
} from './dto/create-transfer.dto';
import { PaymentMethod, TransactionType } from './dto/transaction.enums';
import {
  MonthQueryDto,
  TransactionHistoryQueryDto,
} from './dto/transaction-queries.dto';
import { TransactionsService } from './transactions.service';

class TransactionResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty({ enum: TransactionType }) transactionType!: TransactionType;
  @ApiProperty({ format: 'date', example: '2026-11-21' })
  transactionDate!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: 'integer', format: 'int64', minimum: 1, example: 12345 })
  amountCents!: number;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) categoryId!:
    | string
    | null;
  @ApiProperty({ type: Boolean, nullable: true }) isEssential!: boolean | null;
  @ApiProperty({ enum: PaymentMethod, nullable: true })
  paymentMethod!: PaymentMethod | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  sourceAccountId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  destinationAccountId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  incomeSourceId!: string | null;
  @ApiProperty({ type: String, nullable: true }) workProject!: string | null;
  @ApiProperty({ type: String, nullable: true }) notes!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  cancelledAt!: string | null;
}

class HistoryEntryResponseDto {
  @ApiProperty({ type: TransactionResponseDto })
  transaction!: TransactionResponseDto;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  budgetPeriodId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) reserveId!:
    | string
    | null;
  @ApiProperty({ type: 'integer', format: 'int64', minimum: 0, nullable: true })
  reserveUseAmountCents!: number | null;
  @ApiProperty({ type: String, nullable: true }) categoryName!: string | null;
  @ApiProperty({ type: String, nullable: true }) sourceAccountName!:
    | string
    | null;
  @ApiProperty({ type: String, nullable: true }) destinationAccountName!:
    | string
    | null;
  @ApiProperty({ type: String, nullable: true }) incomeSourceName!:
    | string
    | null;
}

class TransactionHistoryPageResponseDto {
  @ApiProperty({ type: [HistoryEntryResponseDto] })
  entries!: HistoryEntryResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty({ type: 'array', items: { type: 'object' } })
  accounts!: object[];
  @ApiProperty({ type: 'array', items: { type: 'object' } })
  categories!: object[];
}

@ApiTags('transactions')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'transactions', version: '1' })
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get()
  @ApiOperation({ summary: 'Lista movimentações ativas da competência' })
  @ApiOkResponse({ type: [TransactionResponseDto] })
  listForMonth(@CurrentUserId() userId: string, @Query() query: MonthQueryDto) {
    return this.transactions.listForMonth(userId, query.month);
  }

  @Get('all')
  @ApiOperation({ summary: 'Lista todas as movimentações não canceladas' })
  @ApiOkResponse({ type: [TransactionResponseDto] })
  listAll(@CurrentUserId() userId: string) {
    return this.transactions.listAll(userId);
  }

  @Get('history')
  @ApiOperation({ summary: 'Pesquisa o histórico enriquecido e paginado' })
  @ApiOkResponse({ type: TransactionHistoryPageResponseDto })
  history(
    @CurrentUserId() userId: string,
    @Query() query: TransactionHistoryQueryDto,
  ) {
    return this.transactions.history(userId, query);
  }

  @Post('expenses')
  @ApiOperation({
    summary: 'Cria despesa com orçamento e uso de reserva opcionais',
  })
  @ApiCreatedResponse({ type: TransactionResponseDto })
  createExpense(
    @CurrentUserId() userId: string,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.transactions.createExpense(userId, dto);
  }

  @Post('incomes')
  @ApiOperation({ summary: 'Cria receita' })
  @ApiCreatedResponse({ type: TransactionResponseDto })
  createIncome(@CurrentUserId() userId: string, @Body() dto: CreateIncomeDto) {
    return this.transactions.createIncome(userId, dto);
  }

  @Post('transfers')
  @ApiOperation({ summary: 'Cria transferência entre contas' })
  @ApiCreatedResponse({ type: TransactionResponseDto })
  createTransfer(
    @CurrentUserId() userId: string,
    @Body() dto: CreateTransferDto,
  ) {
    return this.transactions.createTransfer(userId, dto);
  }

  @Put('expenses/:id')
  @ApiOperation({ summary: 'Corrige despesa por meio da função PostgreSQL' })
  @ApiOkResponse({ type: TransactionResponseDto })
  correctExpense(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectExpenseDto,
  ) {
    return this.transactions.correctExpense(userId, id, dto);
  }

  @Post('expenses/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancela despesa logicamente e preserva o histórico',
  })
  @ApiOkResponse({ type: TransactionResponseDto })
  cancelExpense(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelTransactionDto,
  ) {
    return this.transactions.cancelExpense(userId, id, dto);
  }

  @Put('incomes/:id')
  @ApiOperation({ summary: 'Corrige receita por meio da função PostgreSQL' })
  @ApiOkResponse({ type: TransactionResponseDto })
  correctIncome(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectIncomeDto,
  ) {
    return this.transactions.correctIncome(userId, id, dto);
  }

  @Post('incomes/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancela receita logicamente e preserva o histórico',
  })
  @ApiOkResponse({ type: TransactionResponseDto })
  cancelIncome(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelTransactionDto,
  ) {
    return this.transactions.cancelIncome(userId, id, dto);
  }

  @Put('transfers/:id')
  @ApiOperation({
    summary: 'Corrige transferência por meio da função PostgreSQL',
  })
  @ApiOkResponse({ type: TransactionResponseDto })
  correctTransfer(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectTransferDto,
  ) {
    return this.transactions.correctTransfer(userId, id, dto);
  }

  @Post('transfers/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancela transferência logicamente e preserva o histórico',
  })
  @ApiOkResponse({ type: TransactionResponseDto })
  cancelTransfer(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelTransactionDto,
  ) {
    return this.transactions.cancelTransfer(userId, id, dto);
  }
}

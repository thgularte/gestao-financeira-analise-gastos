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
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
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
  @ApiProperty({
    format: 'uuid',
    example: '66666666-6666-4666-8666-666666666666',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ enum: TransactionType, example: TransactionType.EXPENSE })
  transactionType!: TransactionType;
  @ApiProperty({ format: 'date', example: '2026-11-21' })
  transactionDate!: string;
  @ApiProperty({ example: 'Mercado' }) description!: string;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    example: 12345,
    description: 'Valor em centavos.',
  })
  amountCents!: number;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '33333333-3333-4333-8333-333333333333',
  })
  categoryId!: string | null;
  @ApiProperty({ type: Boolean, nullable: true, example: true }) isEssential!:
    | boolean
    | null;
  @ApiProperty({
    type: String,
    enum: PaymentMethod,
    nullable: true,
    example: PaymentMethod.PIX,
  })
  paymentMethod!: PaymentMethod | null;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '11111111-1111-4111-8111-111111111111',
  })
  sourceAccountId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, example: null })
  destinationAccountId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, example: null })
  incomeSourceId!: string | null;
  @ApiProperty({ type: String, nullable: true, example: null }) workProject!:
    | string
    | null;
  @ApiProperty({ type: String, nullable: true, example: null }) notes!:
    | string
    | null;
  @ApiProperty({ format: 'date-time', example: '2026-11-21T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-21T12:00:00.000Z' })
  updatedAt!: string;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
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
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 20 })
  pageSize!: number;
  @ApiProperty({ type: () => [HistoryAccountOptionResponseDto] })
  accounts!: HistoryAccountOptionResponseDto[];
  @ApiProperty({ type: () => [HistoryCategoryOptionResponseDto] })
  categories!: HistoryCategoryOptionResponseDto[];
}

class TransactionPageResponseDto {
  @ApiProperty({ type: [TransactionResponseDto] })
  entries!: TransactionResponseDto[];
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
}

class HistoryAccountOptionResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Conta corrente' }) name!: string;
  @ApiProperty({ example: true }) isActive!: boolean;
  @ApiProperty({ enum: ['CHECKING', 'DIGITAL', 'CASH', 'INVESTMENT'] })
  accountType!: 'CHECKING' | 'DIGITAL' | 'CASH' | 'INVESTMENT';
}

class HistoryCategoryOptionResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Alimentação' }) name!: string;
  @ApiProperty({ example: true }) isActive!: boolean;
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

  @Get('all/page')
  @ApiOperation({
    summary: 'Lista movimentações não canceladas com paginação aditiva',
  })
  @ApiOkResponse({ type: TransactionPageResponseDto })
  listAllPage(
    @CurrentUserId() userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.transactions.listAllPage(userId, query);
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

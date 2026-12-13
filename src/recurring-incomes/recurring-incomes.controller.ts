import {
  Body,
  Controller,
  Delete,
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
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import {
  ConfirmReceiptDto,
  CreateRecurringIncomeDto,
  RecurringIncomeActionDto,
  RecurringMonthDto,
} from './dto/recurring-income.dto';
import { RecurringIncomesService } from './recurring-incomes.service';
import { RecurringIncomesPageQueryDto } from './dto/recurring-incomes-page-query.dto';
import { RecurringIncomeOccurrencesPageQueryDto } from './dto/recurring-income-occurrences-page-query.dto';

class RecurringIncomeResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ example: 'Salário mensal' }) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  description!: string | null;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    example: 500000,
    description: 'Valor recorrente em centavos.',
  })
  amountCents!: number;
  @ApiProperty({
    format: 'uuid',
    example: '44444444-4444-4444-8444-444444444444',
  })
  incomeSourceId!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  sourceName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  workName!: string | null;
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 1,
    maximum: 31,
    example: 5,
  })
  expectedDay!: number | null;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '11111111-1111-4111-8111-111111111111',
  })
  destinationAccountId!: string | null;
  @ApiProperty({ format: 'date', example: '2026-11-01' }) startsOn!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  endsOn!: string | null;
  @ApiProperty({ example: true }) isActive!: boolean;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  updatedAt!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  archivedAt!: string | null;
}
class RecurringIncomePageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;
  @ApiProperty({ type: [RecurringIncomeResponseDto] })
  entries!: RecurringIncomeResponseDto[];
}
class IncomeSourceSummaryDto {
  @ApiProperty({
    format: 'uuid',
    example: '44444444-4444-4444-8444-444444444444',
  })
  id!: string;
  @ApiProperty({ example: 'Salário' }) name!: string;
  @ApiProperty({ example: true }) isActive!: boolean;
}
class ReceivedTransactionSummaryDto {
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    example: 500000,
  })
  amountCents!: number;
  @ApiProperty({ format: 'date', example: '2026-11-05' })
  transactionDate!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '11111111-1111-4111-8111-111111111111',
  })
  destinationAccountId!: string | null;
}

class RecurringOccurrenceResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({
    format: 'uuid',
    example: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  })
  recurringIncomeId!: string;
  @ApiProperty({ format: 'date', example: '2026-11-01' }) periodMonth!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-11-05',
  })
  expectedDate!: string | null;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    example: 500000,
  })
  expectedAmountCents!: number;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '44444444-4444-4444-8444-444444444444',
  })
  incomeSourceId!: string | null;
  @ApiProperty({ example: 'Salário mensal' }) nameSnapshot!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  descriptionSnapshot!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  workNameSnapshot!: string | null;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '11111111-1111-4111-8111-111111111111',
  })
  destinationAccountIdSnapshot!: string | null;
  @ApiProperty({
    enum: ['EXPECTED', 'RECEIVED', 'MISSED', 'CANCELLED'],
    example: 'EXPECTED',
  })
  status!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  receivedTransactionId!: string | null;
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  receivedAt!: string | null;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  updatedAt!: string;
  @ApiPropertyOptional({ type: IncomeSourceSummaryDto, nullable: true })
  incomeSource!: IncomeSourceSummaryDto | null;
  @ApiPropertyOptional({ type: ReceivedTransactionSummaryDto, nullable: true })
  receivedTransaction!: ReceivedTransactionSummaryDto | null;
}
class RecurringOccurrencePageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: [RecurringOccurrenceResponseDto] })
  entries!: RecurringOccurrenceResponseDto[];
}
class TransactionIdResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '66666666-6666-4666-8666-666666666666',
  })
  transactionId!: string;
}
class ReasonDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Correção solicitada.',
  })
  @IsOptional()
  @IsString()
  reason?: string | null;
}

@ApiTags('recurring-incomes')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'recurring-incomes', version: '1' })
export class RecurringIncomesController {
  constructor(private readonly service: RecurringIncomesService) {}
  @Get()
  @ApiOperation({ summary: 'Lista receitas recorrentes' })
  @ApiOkResponse({ type: [RecurringIncomeResponseDto] })
  list(@CurrentUserId() uid: string) {
    return this.service.listAll(uid);
  }
  @Get('page')
  @ApiOperation({
    summary:
      'Lista receitas recorrentes com paginação sem alterar a rota legada',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: 'integer',
    minimum: 0,
    maximum: Math.floor(Number.MAX_SAFE_INTEGER / 100),
    default: 0,
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 25,
  })
  @ApiOkResponse({ type: RecurringIncomePageDto })
  listPage(
    @CurrentUserId() uid: string,
    @Query() query: RecurringIncomesPageQueryDto,
  ) {
    return this.service.listPage(uid, query);
  }
  @Post()
  @ApiOperation({ summary: 'Cria configuração de receita recorrente' })
  @ApiCreatedResponse({ type: RecurringIncomeResponseDto })
  create(@CurrentUserId() uid: string, @Body() dto: CreateRecurringIncomeDto) {
    return this.service.create(uid, dto);
  }
  @Put(':id')
  @ApiOperation({ summary: 'Atualiza configuração de receita recorrente' })
  @ApiOkResponse({ type: RecurringIncomeResponseDto })
  update(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRecurringIncomeDto,
  ) {
    return this.service.update(uid, id, dto);
  }
  @Post(':id/deactivate')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Desativa configuração sem apagar ocorrências' })
  @ApiBody({ type: ReasonDto, required: false })
  @ApiNoContentResponse()
  deactivate(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: ReasonDto,
  ) {
    return this.service.deactivate(uid, id, dto?.reason);
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Exclui configuração somente se não houver ocorrências',
  })
  @ApiBody({ type: ReasonDto, required: false })
  @ApiNoContentResponse()
  delete(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: ReasonDto,
  ) {
    return this.service.deleteIfUnused(uid, id, dto?.reason);
  }
}

@ApiTags('recurring-income-occurrences')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'recurring-income-occurrences', version: '1' })
export class RecurringIncomeOccurrencesController {
  constructor(private readonly service: RecurringIncomesService) {}
  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Gera ocorrências esperadas até a competência informada',
  })
  @ApiOkResponse({ schema: { type: 'integer' } })
  generate(@CurrentUserId() uid: string, @Body() dto: RecurringMonthDto) {
    return this.service.generate(uid, dto.month);
  }
  @Get()
  @ApiOperation({ summary: 'Lista previsões de renda da competência' })
  @ApiOkResponse({ type: [RecurringOccurrenceResponseDto] })
  list(@CurrentUserId() uid: string, @Query() dto: RecurringMonthDto) {
    return this.service.listForMonth(uid, dto.month);
  }
  @Get('page')
  @ApiOperation({ summary: 'Lista previsões mensais com paginação aditiva' })
  @ApiOkResponse({ type: RecurringOccurrencePageDto })
  listPage(
    @CurrentUserId() uid: string,
    @Query() dto: RecurringIncomeOccurrencesPageQueryDto,
  ) {
    return this.service.listForMonthPage(uid, dto.month, dto);
  }
  @Post(':id/receipts')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Confirma recebimento e cria receita realizada' })
  @ApiCreatedResponse({ type: TransactionIdResponseDto })
  async confirm(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmReceiptDto,
  ) {
    return { transactionId: await this.service.confirmReceipt(uid, id, dto) };
  }
  @Post(':id/undo-receipt')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Desfaz recebimento e cancela a receita preservando histórico',
  })
  @ApiBody({ type: RecurringIncomeActionDto, required: false })
  @ApiNoContentResponse()
  undo(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: RecurringIncomeActionDto,
  ) {
    return this.service.undoReceipt(uid, id, dto?.reason);
  }
}

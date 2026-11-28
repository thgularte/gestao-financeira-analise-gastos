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
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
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

class RecurringIncomeResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) description!: string | null;
  @ApiProperty({ type: 'integer', format: 'int64' }) amountCents!: number;
  @ApiProperty({ format: 'uuid' }) incomeSourceId!: string;
  @ApiPropertyOptional({ nullable: true }) sourceName!: string | null;
  @ApiPropertyOptional({ nullable: true }) workName!: string | null;
  @ApiPropertyOptional({ nullable: true }) expectedDay!: number | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  destinationAccountId!: string | null;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiPropertyOptional({ format: 'date', nullable: true }) endsOn!:
    | string
    | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({ format: 'date-time', nullable: true }) archivedAt!:
    | string
    | null;
}
class IncomeSourceSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() isActive!: boolean;
}
class ReceivedTransactionSummaryDto {
  @ApiProperty({ type: 'integer', format: 'int64' }) amountCents!: number;
  @ApiProperty({ format: 'date' }) transactionDate!: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  destinationAccountId!: string | null;
}

class RecurringOccurrenceResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ format: 'uuid' }) recurringIncomeId!: string;
  @ApiProperty({ format: 'date' }) periodMonth!: string;
  @ApiPropertyOptional({ format: 'date', nullable: true }) expectedDate!:
    | string
    | null;
  @ApiProperty({ type: 'integer', format: 'int64' })
  expectedAmountCents!: number;
  @ApiPropertyOptional({ format: 'uuid', nullable: true }) incomeSourceId!:
    | string
    | null;
  @ApiProperty() nameSnapshot!: string;
  @ApiPropertyOptional({ nullable: true }) descriptionSnapshot!: string | null;
  @ApiPropertyOptional({ nullable: true }) workNameSnapshot!: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  destinationAccountIdSnapshot!: string | null;
  @ApiProperty({ enum: ['EXPECTED', 'RECEIVED', 'MISSED', 'CANCELLED'] })
  status!: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  receivedTransactionId!: string | null;
  @ApiPropertyOptional({ format: 'date', nullable: true }) receivedAt!:
    | string
    | null;
  @ApiPropertyOptional({ type: IncomeSourceSummaryDto, nullable: true })
  incomeSource!: IncomeSourceSummaryDto | null;
  @ApiPropertyOptional({ type: ReceivedTransactionSummaryDto, nullable: true })
  receivedTransaction!: ReceivedTransactionSummaryDto | null;
}
class TransactionIdResponseDto {
  @ApiProperty({ format: 'uuid' }) transactionId!: string;
}
class ReasonDto {
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() reason?:
    | string
    | null;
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
  async generate(
    @CurrentUserId() uid: string,
    @Body() dto: RecurringMonthDto,
    @Res() response: Response,
  ): Promise<void> {
    const generated = await this.service.generate(uid, dto.month);
    response.json(generated);
  }
  @Get()
  @ApiOperation({ summary: 'Lista previsões de renda da competência' })
  @ApiOkResponse({ type: [RecurringOccurrenceResponseDto] })
  list(@CurrentUserId() uid: string, @Query() dto: RecurringMonthDto) {
    return this.service.listForMonth(uid, dto.month);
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

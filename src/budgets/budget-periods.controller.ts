import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import {
  FinancialMonthBodyDto,
  FinancialMonthQueryDto,
} from './dto/budget.dto';
import { BudgetsService } from './budgets.service';

class BudgetPeriodResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({
    format: 'uuid',
    example: '99999999-9999-4999-8999-999999999999',
  })
  budgetId!: string;
  @ApiProperty({ format: 'date', example: '2026-11-01' }) periodMonth!: string;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 0,
    example: 20000,
    description: 'Valor reservado em centavos.',
  })
  reservedAmountCents!: number;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  updatedAt!: string;
}

class BudgetPeriodUsageResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  })
  budgetPeriodId!: string;
  @ApiProperty({ type: 'integer', format: 'int64', minimum: 0, example: 7500 })
  usedAmountCents!: number;
}

class BudgetPeriodChoiceResponseDto extends BudgetPeriodResponseDto {
  @ApiProperty({ type: 'integer', format: 'int64', minimum: 0, example: 7500 })
  usedAmountCents!: number;
  @ApiProperty({ type: 'integer', format: 'int64', minimum: 0, example: 12500 })
  remainingAmountCents!: number;
  @ApiProperty({ example: 'Orçamento de alimentação' }) budgetName!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '33333333-3333-4333-8333-333333333333',
  })
  categoryId!: string | null;
  @ApiProperty({ example: true }) isActive!: boolean;
  @ApiProperty({ format: 'date', example: '2026-11-01' }) startsOn!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  endsOn!: string | null;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  archivedAt!: string | null;
}

@ApiTags('budget-periods')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'budget-periods', version: '1' })
export class BudgetPeriodsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Gera os períodos elegíveis até a competência informada',
  })
  @ApiOkResponse({
    description: 'Número de períodos de orçamento inseridos.',
    schema: { type: 'integer', example: 3 },
  })
  generateForMonth(
    @CurrentUserId() userId: string,
    @Body() dto: FinancialMonthBodyDto,
  ) {
    return this.budgets.generateForMonth(userId, dto.month);
  }

  @Get()
  @ApiQuery({ type: FinancialMonthQueryDto })
  @ApiOperation({ summary: 'Lista períodos de orçamento da competência' })
  @ApiOkResponse({ type: [BudgetPeriodResponseDto] })
  listForMonth(
    @CurrentUserId() userId: string,
    @Query() query: FinancialMonthQueryDto,
  ) {
    return this.budgets.listPeriodsForMonth(userId, query.month);
  }

  @Get('choices')
  @ApiQuery({ type: FinancialMonthQueryDto })
  @ApiOperation({
    summary: 'Lista períodos com dados do budget e uso para seleção de despesa',
  })
  @ApiOkResponse({ type: [BudgetPeriodChoiceResponseDto] })
  listChoicesForMonth(
    @CurrentUserId() userId: string,
    @Query() query: FinancialMonthQueryDto,
  ) {
    return this.budgets.listChoicesForMonth(userId, query.month);
  }

  @Get('usage')
  @ApiQuery({ type: FinancialMonthQueryDto })
  @ApiOperation({ summary: 'Consulta o consumo de orçamento da competência' })
  @ApiOkResponse({ type: [BudgetPeriodUsageResponseDto] })
  listUsageForMonth(
    @CurrentUserId() userId: string,
    @Query() query: FinancialMonthQueryDto,
  ) {
    return this.budgets.listUsageForMonth(userId, query.month);
  }
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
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
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ format: 'uuid' }) budgetId!: string;
  @ApiProperty({ format: 'date', example: '2026-11-01' }) periodMonth!: string;
  @ApiProperty({ type: 'integer', format: 'int64' })
  reservedAmountCents!: number;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

class BudgetPeriodUsageResponseDto {
  @ApiProperty({ format: 'uuid' }) budgetPeriodId!: string;
  @ApiProperty({ type: 'integer', format: 'int64' }) usedAmountCents!: number;
}

class BudgetPeriodChoiceResponseDto extends BudgetPeriodResponseDto {
  @ApiProperty({ type: 'integer', format: 'int64' }) usedAmountCents!: number;
  @ApiProperty({ type: 'integer', format: 'int64' })
  remainingAmountCents!: number;
  @ApiProperty() budgetName!: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true }) categoryId!:
    | string
    | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiPropertyOptional({ format: 'date', nullable: true }) endsOn!:
    | string
    | null;
  @ApiPropertyOptional({ format: 'date-time', nullable: true }) archivedAt!:
    | string
    | null;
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
  async generateForMonth(
    @CurrentUserId() userId: string,
    @Body() dto: FinancialMonthBodyDto,
    @Res() response: Response,
  ): Promise<void> {
    const generated = await this.budgets.generateForMonth(userId, dto.month);
    response.json(generated);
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

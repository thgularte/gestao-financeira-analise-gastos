import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { TransactionType } from '../transactions/dto/transaction.enums';
import { DashboardMonthQueryDto } from './dto/dashboard-query.dto';
import { DashboardService } from './dashboard.service';

class DashboardCategoryDto {
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty() categoryName!: string;
  @ApiProperty() amountCents!: number;
}
class DashboardAccountDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['CHECKING', 'DIGITAL', 'CASH', 'INVESTMENT'] })
  accountType!: 'CHECKING' | 'DIGITAL' | 'CASH' | 'INVESTMENT';
  @ApiProperty() balanceCents!: number;
}
class DashboardRecentMovementDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: TransactionType }) transactionType!: TransactionType;
  @ApiProperty({ format: 'date' }) transactionDate!: string;
  @ApiProperty() amountCents!: number;
}
class DashboardSummaryDto {
  @ApiProperty({ format: 'date' }) monthStart!: string;
  @ApiProperty({ format: 'date' }) monthEndExclusive!: string;
  @ApiProperty() cashBalanceCents!: number;
  @ApiProperty() availableBalanceCents!: number;
  @ApiProperty() incomeCents!: number;
  @ApiProperty() expensesCents!: number;
  @ApiProperty() immediateExpensesCents!: number;
  @ApiProperty() cardInstallmentExpensesCents!: number;
  @ApiProperty() essentialExpenseCents!: number;
  @ApiProperty() nonEssentialExpenseCents!: number;
  @ApiProperty({ type: Number, nullable: true, example: null })
  essentialExpensePercent!: number | null;
  @ApiProperty({ type: Number, nullable: true, example: null })
  nonEssentialExpensePercent!: number | null;
  @ApiProperty({ type: [DashboardCategoryDto] })
  categorySpending!: DashboardCategoryDto[];
  @ApiProperty() resultCents!: number;
  @ApiProperty() fixedBillCommitmentCents!: number;
  @ApiProperty() budgetCommitmentCents!: number;
  @ApiProperty() reserveCommitmentCents!: number;
  @ApiProperty() statementCommitmentCents!: number;
  @ApiProperty() totalCommittedCents!: number;
  @ApiProperty({ type: [DashboardAccountDto] })
  accounts!: DashboardAccountDto[];
  @ApiProperty({ type: [DashboardRecentMovementDto] })
  recentMovements!: DashboardRecentMovementDto[];
}
class DashboardCommitmentsDto {
  @ApiProperty({ format: 'date' }) monthStart!: string;
  @ApiProperty() fixedBillCommitmentCents!: number;
  @ApiProperty() budgetCommitmentCents!: number;
  @ApiProperty() reserveCommitmentCents!: number;
  @ApiProperty() statementCommitmentCents!: number;
  @ApiProperty() totalCommittedCents!: number;
}
class DashboardCardInstallmentsDto {
  @ApiProperty() essentialCents!: number;
  @ApiProperty() nonEssentialCents!: number;
  @ApiProperty() totalCents!: number;
}
class DashboardProjectionDto {
  @ApiProperty({ format: 'date' }) periodMonth!: string;
  @ApiProperty() expectedIncomeCents!: number;
  @ApiProperty() expectedFixedBillsCents!: number;
  @ApiProperty() budgetCents!: number;
  @ApiProperty() contractedInstallmentsCents!: number;
  @ApiProperty() projectedResultCents!: number;
}

@ApiTags('dashboard')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'dashboard', version: '1' })
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  @ApiQuery({
    name: 'month',
    required: true,
    format: 'date',
    example: '2026-11-01',
  })
  @ApiOperation({
    summary: 'Retorna o resumo financeiro calculado para a competência',
  })
  @ApiOkResponse({ type: DashboardSummaryDto })
  summary(
    @CurrentUserId() userId: string,
    @Query() query: DashboardMonthQueryDto,
  ) {
    return this.dashboard.summary(userId, query.month);
  }

  @Get('commitments')
  @ApiQuery({
    name: 'month',
    required: true,
    format: 'date',
    example: '2026-11-01',
  })
  @ApiOperation({
    summary: 'Retorna os componentes de compromisso do saldo disponível',
  })
  @ApiOkResponse({ type: DashboardCommitmentsDto })
  commitments(
    @CurrentUserId() userId: string,
    @Query() query: DashboardMonthQueryDto,
  ) {
    return this.dashboard.commitments(userId, query.month);
  }

  @Get('category-spending')
  @ApiQuery({
    name: 'month',
    required: true,
    format: 'date',
    example: '2026-11-01',
  })
  @ApiOperation({ summary: 'Lista despesas reconhecidas por categoria' })
  @ApiOkResponse({ type: [DashboardCategoryDto] })
  categorySpending(
    @CurrentUserId() userId: string,
    @Query() query: DashboardMonthQueryDto,
  ) {
    return this.dashboard.categorySpending(userId, query.month);
  }

  @Get('card-installments')
  @ApiQuery({
    name: 'month',
    required: true,
    format: 'date',
    example: '2026-11-01',
  })
  @ApiOperation({
    summary: 'Retorna classificação e total das parcelas reconhecidas no mês',
  })
  @ApiOkResponse({ type: DashboardCardInstallmentsDto })
  cardInstallments(
    @CurrentUserId() userId: string,
    @Query() query: DashboardMonthQueryDto,
  ) {
    return this.dashboard.cardInstallments(userId, query.month);
  }

  @Get('next-month')
  @ApiQuery({
    name: 'month',
    required: true,
    format: 'date',
    example: '2026-11-01',
    description: 'Mês atual; a resposta projeta a competência seguinte.',
  })
  @ApiOperation({
    summary: 'Calcula projeção de leitura sem gerar ocorrências ou transações',
  })
  @ApiOkResponse({ type: DashboardProjectionDto })
  nextMonth(
    @CurrentUserId() userId: string,
    @Query() query: DashboardMonthQueryDto,
  ) {
    return this.dashboard.nextMonth(userId, query.month);
  }
}

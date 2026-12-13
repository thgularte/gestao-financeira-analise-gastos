import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { CreateBudgetDto } from './dto/budget.dto';
import { BudgetsService } from './budgets.service';
import { BudgetsPageQueryDto } from './dto/budgets-page-query.dto';

export class BudgetResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '99999999-9999-4999-8999-999999999999',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ example: 'Orçamento de alimentação' }) name!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '33333333-3333-4333-8333-333333333333',
  })
  categoryId!: string | null;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    example: 20000,
    description: 'Limite mensal em centavos.',
  })
  monthlyAmountCents!: number;
  @ApiProperty({ example: true }) isActive!: boolean;
  @ApiProperty({ format: 'date', example: '2026-11-01' }) startsOn!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  endsOn!: string | null;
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

class BudgetPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;
  @ApiProperty({ type: [BudgetResponseDto] })
  entries!: BudgetResponseDto[];
}

@ApiTags('budgets')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'budgets', version: '1' })
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Get()
  @ApiOperation({ summary: 'Lista os orçamentos do usuário autenticado' })
  @ApiOkResponse({ type: [BudgetResponseDto] })
  listAll(@CurrentUserId() userId: string) {
    return this.budgets.listAll(userId);
  }

  @Get('page')
  @ApiOperation({
    summary: 'Lista orçamentos com paginação sem alterar a rota legada',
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
  @ApiOkResponse({ type: BudgetPageDto })
  listPage(
    @CurrentUserId() userId: string,
    @Query() query: BudgetsPageQueryDto,
  ) {
    return this.budgets.listPage(userId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Cria um orçamento recorrente mensal' })
  @ApiCreatedResponse({ type: BudgetResponseDto })
  create(@CurrentUserId() userId: string, @Body() dto: CreateBudgetDto) {
    return this.budgets.create(userId, dto);
  }
}

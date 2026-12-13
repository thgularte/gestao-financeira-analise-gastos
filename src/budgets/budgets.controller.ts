import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { CreateBudgetDto } from './dto/budget.dto';
import { BudgetsService } from './budgets.service';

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

  @Post()
  @ApiOperation({ summary: 'Cria um orçamento recorrente mensal' })
  @ApiCreatedResponse({ type: BudgetResponseDto })
  create(@CurrentUserId() userId: string, @Body() dto: CreateBudgetDto) {
    return this.budgets.create(userId, dto);
  }
}

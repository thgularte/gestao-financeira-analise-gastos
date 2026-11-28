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
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true }) categoryId!:
    | string
    | null;
  @ApiProperty({ type: 'integer', format: 'int64' })
  monthlyAmountCents!: number;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiPropertyOptional({ format: 'date', nullable: true }) endsOn!:
    | string
    | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({ format: 'date-time', nullable: true }) archivedAt!:
    | string
    | null;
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

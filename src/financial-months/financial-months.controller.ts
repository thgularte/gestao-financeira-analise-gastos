import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { FinancialMonthBodyDto } from '../budgets/dto/budget.dto';
import { FinancialMonthsService } from './financial-months.service';

@ApiTags('financial-months')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'financial-months', version: '1' })
export class FinancialMonthsController {
  constructor(private readonly financialMonths: FinancialMonthsService) {}

  @Post('bootstrap')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Inicializa competências mensais até o mês informado',
    description:
      'O PostgreSQL também gera ocorrências de contas fixas e receitas recorrentes por meio das funções existentes.',
  })
  @ApiOkResponse({
    description: 'Número de meses inicializados.',
    schema: { type: 'integer', example: 1 },
  })
  bootstrap(
    @CurrentUserId() userId: string,
    @Body() dto: FinancialMonthBodyDto,
  ) {
    return this.financialMonths.bootstrapThrough(
      userId,
      dto.month,
    );
  }
}

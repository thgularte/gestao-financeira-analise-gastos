import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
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
  async bootstrap(
    @CurrentUserId() userId: string,
    @Body() dto: FinancialMonthBodyDto,
    @Res() response: Response,
  ): Promise<void> {
    const initialized = await this.financialMonths.bootstrapThrough(
      userId,
      dto.month,
    );
    response.json(initialized);
  }
}

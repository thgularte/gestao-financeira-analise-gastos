import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import {
  CreateDebtDto,
  DebtResponseDto,
  RecordDebtPaymentDto,
  UndoDebtPaymentDto,
} from './dto/debt.dto';
import { DebtsService } from './debts.service';

class DebtIdResponseDto {
  @ApiProperty() id!: string;
}

@ApiTags('debts')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'debts', version: '1' })
export class DebtsController {
  constructor(private readonly debts: DebtsService) {}

  @Get()
  @ApiOperation({ summary: 'Lista dívidas e pagamentos ativos' })
  @ApiOkResponse({ type: [DebtResponseDto] })
  list(@CurrentUserId() userId: string) {
    return this.debts.list(userId);
  }

  @Post()
  @ApiOperation({ summary: 'Registra dívida sem movimentar caixa' })
  @ApiCreatedResponse({ type: DebtIdResponseDto })
  async create(@CurrentUserId() userId: string, @Body() dto: CreateDebtDto) {
    return { id: await this.debts.create(userId, dto) };
  }

  @Post(':id/payments')
  @ApiOperation({ summary: 'Registra pagamento de dívida' })
  @ApiCreatedResponse({
    type: DebtIdResponseDto,
    description: 'id é o UUID do pagamento.',
  })
  async pay(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordDebtPaymentDto,
  ) {
    return { id: await this.debts.pay(userId, id, dto) };
  }

  @Post('payments/:id/undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Desfaz pagamento sem apagar histórico' })
  @ApiNoContentResponse()
  undo(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UndoDebtPaymentDto = new UndoDebtPaymentDto(),
  ) {
    return this.debts.undo(userId, id, dto.reason);
  }
}

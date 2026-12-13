import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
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
import { DebtsPageQueryDto } from './dto/debts-page-query.dto';

class DebtPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;
  @ApiProperty({ type: [DebtResponseDto] })
  entries!: DebtResponseDto[];
}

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

  @Get('page')
  @ApiOperation({
    summary: 'Lista dívidas com paginação sem alterar a rota legada',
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
  @ApiOkResponse({ type: DebtPageDto })
  listPage(@CurrentUserId() userId: string, @Query() query: DebtsPageQueryDto) {
    return this.debts.listPage(userId, query);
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

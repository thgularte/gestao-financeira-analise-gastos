import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateCardDto, UpdateCardMetadataDto } from './dto/card.dto';
import {
  CancelCreditPurchaseDto,
  CorrectCreditPurchaseStructureDto,
  CreditPurchaseDto,
  InProgressCreditPurchaseDto,
  PurchaseDetailsDto,
} from './dto/credit-purchase.dto';
import {
  CardsQueryDto,
  InstallmentQueryDto,
  StatementPageQueryDto,
  StatementQueryDto,
} from './dto/card-query.dto';
import { PayCardStatementDto } from './dto/card-statement-payment.dto';
import { CardsService } from './cards.service';
import { CardsPageQueryDto } from './dto/cards-page-query.dto';

class CardResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '77777777-7777-4777-8777-777777777777',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ example: 'Cartão principal' }) name!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Banco Exemplo',
  })
  institutionName!: string | null;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 31, example: 10 })
  closingDay!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 31, example: 20 })
  dueDay!: number;
  @ApiPropertyOptional({
    type: 'integer',
    format: 'int64',
    nullable: true,
    minimum: 1,
    example: 500000,
  })
  creditLimitCents!: number | null;
  @ApiProperty({ example: true }) isActive!: boolean;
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
class CardPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;
  @ApiProperty({ type: [CardResponseDto] })
  entries!: CardResponseDto[];
}
class IdResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '77777777-7777-4777-8777-777777777777',
  })
  id!: string;
}
class CancelledPurchaseResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '88888888-8888-4888-8888-888888888888',
  })
  id!: string;
  @ApiProperty({ example: 'Compra parcelada cancelada' }) description!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-21T12:00:00.000Z' })
  cancelledAt!: string;
}
class CancelledPurchasePageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: [CancelledPurchaseResponseDto] })
  entries!: CancelledPurchaseResponseDto[];
}
class MonthlyInstallmentResponseDto {
  @ApiProperty({ format: 'date', example: '2026-12-01' })
  statementMonth!: string;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 0,
    example: 12500,
    description: 'Valor da parcela em centavos.',
  })
  amountCents!: number;
}

@ApiTags('cards')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'cards', version: '1' })
export class CardsController {
  constructor(private readonly cards: CardsService) {}
  @Get()
  @ApiOperation({ summary: 'Lista cartões do usuário autenticado' })
  @ApiOkResponse({ type: [CardResponseDto] })
  list(@CurrentUserId() uid: string, @Query() q: CardsQueryDto) {
    return this.cards.list(
      uid,
      q.active === undefined ? undefined : q.active === 'true',
    );
  }
  @Get('page')
  @ApiOperation({
    summary: 'Lista cartões com paginação sem alterar a rota legada',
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
  @ApiQuery({ name: 'active', required: false, enum: ['true', 'false'] })
  @ApiOkResponse({ type: CardPageDto })
  listPage(@CurrentUserId() uid: string, @Query() q: CardsPageQueryDto) {
    return this.cards.listPage(
      uid,
      q,
      q.active === undefined ? undefined : q.active === 'true',
    );
  }
  @Post()
  @ApiOperation({ summary: 'Cria cartão de crédito' })
  @ApiCreatedResponse({ type: CardResponseDto })
  create(@CurrentUserId() uid: string, @Body() d: CreateCardDto) {
    return this.cards.create(uid, d);
  }
  @Patch(':id')
  @ApiOperation({ summary: 'Atualiza nome e instituição do cartão' })
  @ApiOkResponse({ type: CardResponseDto })
  update(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: UpdateCardMetadataDto,
  ) {
    return this.cards.update(uid, id, d);
  }
  @Post(':id/archive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Arquiva cartão' })
  @ApiNoContentResponse()
  archive(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cards.archive(uid, id);
  }
  @Post(':id/reactivate')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Reativa cartão' })
  @ApiNoContentResponse()
  reactivate(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cards.reactivate(uid, id);
  }
  @Post(':cardId/purchases')
  @ApiOperation({ summary: 'Cria compra parcelada' })
  @ApiCreatedResponse({ type: IdResponseDto })
  createPurchase(
    @CurrentUserId() uid: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() d: CreditPurchaseDto,
  ) {
    return this.cards.createPurchase(uid, cardId, d);
  }
  @Post(':cardId/purchases/in-progress')
  @ApiOperation({ summary: 'Importa compra parcelada já em andamento' })
  @ApiCreatedResponse({ type: IdResponseDto })
  createInProgress(
    @CurrentUserId() uid: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() d: InProgressCreditPurchaseDto,
  ) {
    return this.cards.createInProgress(uid, cardId, d);
  }
  @Put('purchases/:id/structure')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Corrige estrutura de parcelas' })
  @ApiNoContentResponse()
  correctStructure(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: CorrectCreditPurchaseStructureDto,
  ) {
    return this.cards.correctStructure(uid, id, d);
  }
  @Patch('purchases/:id/details')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Atualiza descrição, categoria, notas e essencialidade da compra',
  })
  @ApiNoContentResponse()
  updateDetails(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: PurchaseDetailsDto,
  ) {
    return this.cards.updatePurchaseDetails(uid, id, d);
  }
  @Post('purchases/:id/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancela compra logicamente pelo fluxo PostgreSQL' })
  @ApiNoContentResponse()
  cancel(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: CancelCreditPurchaseDto,
  ) {
    return this.cards.cancelPurchase(uid, id, d);
  }
  @Get('purchases/cancelled')
  @ApiOperation({ summary: 'Lista compras canceladas' })
  @ApiOkResponse({ type: [CancelledPurchaseResponseDto] })
  listCancelled(@CurrentUserId() uid: string) {
    return this.cards.listCancelled(uid);
  }
  @Get('purchases/cancelled/page')
  @ApiOperation({
    summary: 'Lista compras canceladas com paginação aditiva',
  })
  @ApiOkResponse({ type: CancelledPurchasePageDto })
  listCancelledPage(
    @CurrentUserId() uid: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.cards.listCancelledPage(uid, query);
  }
  @Get('installments')
  @ApiOperation({ summary: 'Lista parcelas de uma competência de fatura' })
  @ApiOkResponse({ type: [MonthlyInstallmentResponseDto] })
  installments(@CurrentUserId() uid: string, @Query() q: InstallmentQueryDto) {
    return this.cards.listInstallments(uid, q.statementMonth);
  }
}

class StatementInstallmentResponseDto {
  @ApiProperty({ format: 'uuid' }) purchaseId!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  categoryId!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: null }) notes!:
    | string
    | null;
  @ApiProperty() isEssential!: boolean;
  @ApiProperty() description!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  categoryName!: string | null;
  @ApiProperty() installmentNumber!: number;
  @ApiProperty() installmentCount!: number;
  @ApiProperty() trackingStartInstallment!: number;
  @ApiProperty({ format: 'date' }) purchaseDate!: string;
  @ApiProperty({ type: 'integer', format: 'int64' }) totalAmountCents!: number;
  @ApiProperty({ format: 'uuid' }) cardId!: string;
  @ApiProperty({ format: 'date' }) firstStatementMonth!: string;
  @ApiProperty({ type: 'integer', format: 'int64' }) amountCents!: number;
}
class StatementCategoryResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}
class StatementResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) cardId!: string;
  @ApiProperty() cardName!: string;
  @ApiProperty({ format: 'date' }) statementMonth!: string;
  @ApiProperty({ format: 'date' }) closingDate!: string;
  @ApiProperty({ format: 'date' }) dueDate!: string;
  @ApiProperty({ enum: ['OPEN', 'CLOSED', 'PAID'] }) status!: string;
  @ApiProperty({ type: 'integer', format: 'int64' }) totalAmountCents!: number;
  @ApiProperty({ type: 'integer', format: 'int64' }) paidAmountCents!: number;
  @ApiProperty({ type: [StatementInstallmentResponseDto] })
  installments!: StatementInstallmentResponseDto[];
  @ApiProperty({ type: [StatementCategoryResponseDto] })
  categories!: StatementCategoryResponseDto[];
}
class StatementPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: [StatementResponseDto] })
  entries!: StatementResponseDto[];
}
class StatementPaymentResponseDto {
  @ApiProperty({ format: 'uuid' }) paymentId!: string;
  @ApiProperty({ format: 'uuid' }) transactionId!: string;
  @ApiProperty({ format: 'uuid' }) statementId!: string;
  @ApiProperty({ type: 'integer', format: 'int64' }) amountCents!: number;
  @ApiProperty({ type: 'integer', format: 'int64' })
  pendingAmountCents!: number;
  @ApiProperty({ enum: ['OPEN', 'CLOSED', 'PAID'] }) status!: string;
}

@ApiTags('card-statements')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'card-statements', version: '1' })
export class CardStatementsController {
  constructor(private readonly cards: CardsService) {}
  @Get('page')
  @ApiOperation({ summary: 'Lista faturas com paginação aditiva' })
  @ApiOkResponse({ type: StatementPageDto })
  listPage(@CurrentUserId() uid: string, @Query() q: StatementPageQueryDto) {
    return this.cards.listStatementsPage(uid, q.today, q);
  }
  @Get()
  @ApiOperation({
    summary: 'Lista faturas enriquecidas com compras, parcelas e pagamentos',
  })
  @ApiOkResponse({ type: [StatementResponseDto] })
  list(@CurrentUserId() uid: string, @Query() q: StatementQueryDto) {
    return this.cards.listStatements(uid, q.today);
  }
  @Post(':id/payments')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Paga total ou parcialmente uma fatura sem criar despesa duplicada',
  })
  @ApiOkResponse({ type: StatementPaymentResponseDto })
  pay(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: PayCardStatementDto,
  ) {
    return this.cards.payStatement(
      uid,
      id,
      d.sourceAccountId,
      d.amountCents,
      d.paymentDate,
    );
  }
}

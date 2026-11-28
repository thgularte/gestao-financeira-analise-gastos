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
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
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
  StatementQueryDto,
} from './dto/card-query.dto';
import { PayCardStatementDto } from './dto/card-statement-payment.dto';
import { CardsService } from './cards.service';

class CardResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) institutionName!: string | null;
  @ApiProperty() closingDay!: number;
  @ApiProperty() dueDay!: number;
  @ApiPropertyOptional({ type: 'integer', format: 'int64', nullable: true })
  creditLimitCents!: number | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({ format: 'date-time', nullable: true }) archivedAt!:
    | string
    | null;
}
class IdResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
}
class CancelledPurchaseResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ format: 'date-time' }) cancelledAt!: string;
}
class MonthlyInstallmentResponseDto {
  @ApiProperty({ format: 'date' }) statementMonth!: string;
  @ApiProperty({ type: 'integer', format: 'int64' }) amountCents!: number;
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
  @Get('installments')
  @ApiOperation({ summary: 'Lista parcelas de uma competência de fatura' })
  @ApiOkResponse({ type: [MonthlyInstallmentResponseDto] })
  installments(@CurrentUserId() uid: string, @Query() q: InstallmentQueryDto) {
    return this.cards.listInstallments(uid, q.statementMonth);
  }
}

class StatementInstallmentResponseDto {
  @ApiProperty({ format: 'uuid' }) purchaseId!: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true }) categoryId!:
    | string
    | null;
  @ApiPropertyOptional({ nullable: true }) notes!: string | null;
  @ApiProperty() isEssential!: boolean;
  @ApiProperty() description!: string;
  @ApiPropertyOptional({ nullable: true }) categoryName!: string | null;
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

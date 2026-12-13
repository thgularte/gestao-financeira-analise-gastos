import { PaymentMethod } from '../transactions/dto/transaction.enums';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import {
  CreateInvestmentMovementDto,
  CreateValuationDto,
  CorrectInvestmentMovementDto,
  InvestmentActionDto,
  InvestmentCreateDto,
  InvestmentListQueryDto,
  InvestmentMetadataDto,
  UpdateValuationDto,
} from './dto/investment.dto';
import { InvestmentsService } from './investments.service';
import { InvestmentsPageQueryDto } from './dto/investments-page-query.dto';
import { InvestmentValuationsPageQueryDto } from './dto/investment-valuations-page-query.dto';
import { InvestmentMovementsPageQueryDto } from './dto/investment-movements-page-query.dto';

class InvestmentResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ format: 'uuid' }) accountId!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  description!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  archivedAt!: string | null;
}
class InvestmentPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;
  @ApiProperty({ type: [InvestmentResponseDto] })
  entries!: InvestmentResponseDto[];
}
class ValuationPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: () => [ValuationResponseDto] })
  entries!: ValuationResponseDto[];
}
class InvestmentMovementPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: () => [InvestmentMovementResponseDto] })
  entries!: InvestmentMovementResponseDto[];
}
class ValuationResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ format: 'uuid' }) investmentId!: string;
  @ApiProperty({ format: 'date' }) valuationDate!: string;
  @ApiProperty({ type: 'integer', format: 'int64' })
  observedBalanceCents!: number;
  @ApiPropertyOptional({ type: String, nullable: true, example: null }) notes!:
    | string
    | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  cancelledAt!: string | null;
}
class InvestmentMovementResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ enum: ['INVESTMENT_TRANSFER'] })
  transactionType!: 'INVESTMENT_TRANSFER';
  @ApiProperty({ format: 'date' }) transactionDate!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: 'integer', format: 'int64' }) amountCents!: number;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, example: null })
  categoryId!: string | null;
  @ApiProperty({ type: Boolean, nullable: true, example: null })
  isEssential!: boolean | null;
  @ApiProperty({
    type: String,
    enum: PaymentMethod,
    nullable: true,
    example: null,
  })
  paymentMethod!: PaymentMethod | null;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  sourceAccountId!: string | null;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  destinationAccountId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, example: null })
  incomeSourceId!: string | null;
  @ApiProperty({ type: String, nullable: true, example: null })
  workProject!: string | null;
  @ApiProperty({ type: String, nullable: true, example: null })
  notes!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  cancelledAt!: string | null;
}

@ApiTags('investments')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'investments', version: '1' })
export class InvestmentsController {
  constructor(private readonly service: InvestmentsService) {}
  @Get()
  @ApiOperation({ summary: 'Lista investimentos ativos' })
  @ApiQuery({ name: 'active', required: false, enum: ['true'] })
  @ApiOkResponse({ type: [InvestmentResponseDto] })
  list(@CurrentUserId() uid: string, @Query() query: InvestmentListQueryDto) {
    return this.service.listActive(uid, query.active);
  }
  @Get('page')
  @ApiOperation({
    summary:
      'Lista investimentos ativos com paginação sem alterar a rota legada',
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
  @ApiQuery({ name: 'active', required: false, enum: ['true'] })
  @ApiOkResponse({ type: InvestmentPageDto })
  listPage(
    @CurrentUserId() uid: string,
    @Query() query: InvestmentsPageQueryDto,
  ) {
    return this.service.listPage(uid, query);
  }
  @Post()
  @ApiOperation({
    summary: 'Cria investimento associado a uma conta INVESTMENT',
  })
  @ApiCreatedResponse({ type: InvestmentResponseDto })
  create(@CurrentUserId() uid: string, @Body() dto: InvestmentCreateDto) {
    return this.service.create(uid, dto);
  }
  @Patch(':id')
  @ApiOperation({ summary: 'Atualiza metadados do investimento' })
  @ApiOkResponse({ type: InvestmentResponseDto })
  update(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InvestmentMetadataDto,
  ) {
    return this.service.update(uid, id, dto);
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Exclui investimento sem histórico' })
  @ApiNoContentResponse()
  delete(@CurrentUserId() uid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.delete(uid, id);
  }
  @Get(':id/valuations')
  @ApiOkResponse({ type: [ValuationResponseDto] })
  valuations(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.valuations(uid, id);
  }
  @Get(':id/valuations/page')
  @ApiOperation({ summary: 'Lista avaliações do investimento com paginação' })
  @ApiOkResponse({ type: ValuationPageDto })
  valuationsPage(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: InvestmentValuationsPageQueryDto,
  ) {
    return this.service.valuationsPage(uid, id, query);
  }
  @Post(':id/valuations')
  @ApiCreatedResponse({ type: ValuationResponseDto })
  createValuation(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateValuationDto,
  ) {
    return this.service.createValuation(uid, id, dto);
  }
  @Get('valuations/active')
  @ApiOkResponse({ type: [ValuationResponseDto] })
  activeValuations(@CurrentUserId() uid: string) {
    return this.service.activeValuations(uid);
  }
  @Get('valuations/active/page')
  @ApiOperation({ summary: 'Lista avaliações ativas com paginação aditiva' })
  @ApiOkResponse({ type: ValuationPageDto })
  activeValuationsPage(
    @CurrentUserId() uid: string,
    @Query() query: InvestmentValuationsPageQueryDto,
  ) {
    return this.service.activeValuationsPage(uid, query);
  }
  @Put('valuations/:id')
  @ApiOkResponse({ type: ValuationResponseDto })
  updateValuation(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateValuationDto,
  ) {
    return this.service.updateValuation(uid, id, dto);
  }
  @Delete('valuations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ type: InvestmentActionDto, required: false })
  @ApiNoContentResponse()
  deleteValuation(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: InvestmentActionDto,
  ) {
    return this.service.deleteValuation(uid, id, dto?.reason ?? undefined);
  }
  @Get('movements/active')
  @ApiOkResponse({ type: [InvestmentMovementResponseDto] })
  activeMovements(@CurrentUserId() uid: string) {
    return this.service.activeMovements(uid);
  }
  @Get('movements/active/page')
  @ApiOperation({
    summary: 'Lista movimentações ativas de investimento paginadas',
  })
  @ApiOkResponse({ type: InvestmentMovementPageDto })
  activeMovementsPage(
    @CurrentUserId() uid: string,
    @Query() query: InvestmentMovementsPageQueryDto,
  ) {
    return this.service.activeMovementsPage(uid, query);
  }
  @Post('movements')
  @ApiCreatedResponse({ type: InvestmentMovementResponseDto })
  createMovement(
    @CurrentUserId() uid: string,
    @Body() dto: CreateInvestmentMovementDto,
  ) {
    return this.service.createMovement(uid, dto);
  }
  @Put('movements/:id')
  @ApiOkResponse({ type: InvestmentMovementResponseDto })
  correctMovement(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectInvestmentMovementDto,
  ) {
    return this.service.correctMovement(uid, id, dto);
  }
  @Post('movements/:id/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ type: InvestmentActionDto, required: false })
  @ApiNoContentResponse()
  cancelMovement(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: InvestmentActionDto,
  ) {
    return this.service.cancelMovement(uid, id, dto?.reason ?? undefined);
  }
}

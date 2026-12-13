import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import {
  CreateFixedBillDto,
  FixedBillActionReasonDto,
  FixedBillUpdateDto,
  MonthDto,
  PayFixedBillDto,
} from './dto/fixed-bill.dto';
import { FixedBillsService } from './fixed-bills.service';
import { FixedBillsPageQueryDto } from './dto/fixed-bills-page-query.dto';
import { FixedBillOccurrencesPageQueryDto } from './dto/fixed-bill-occurrences-page-query.dto';

class FixedBillResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ example: 'Aluguel' }) name!: string;
  @ApiProperty({
    format: 'uuid',
    example: '33333333-3333-4333-8333-333333333333',
  })
  categoryId!: string;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    example: 125000,
    description: 'Valor estimado em centavos.',
  })
  estimatedAmountCents!: number;
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 1,
    maximum: 31,
    example: 10,
  })
  expectedDay!: number | null;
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
class FixedBillPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;
  @ApiProperty({ type: [FixedBillResponseDto] })
  entries!: FixedBillResponseDto[];
}
class OccurrenceResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({
    format: 'uuid',
    example: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  })
  fixedBillId!: string;
  @ApiProperty({ format: 'date', example: '2026-11-01' }) periodMonth!: string;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 0,
    example: 125000,
  })
  reservedAmountCents!: number;
  @ApiPropertyOptional({
    type: 'integer',
    format: 'int64',
    nullable: true,
    minimum: 0,
    example: null,
  })
  actualAmountCents!: number | null;
  @ApiProperty({ enum: ['PENDING', 'PAID', 'CANCELLED'], example: 'PENDING' })
  status!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  paymentTransactionId!: string | null;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  paidAt!: string | null;
  @ApiProperty({ example: 'Aluguel' }) nameSnapshot!: string;
  @ApiProperty({
    format: 'uuid',
    example: '33333333-3333-4333-8333-333333333333',
  })
  categoryIdSnapshot!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  updatedAt!: string;
}
class OccurrencePageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: [OccurrenceResponseDto] })
  entries!: OccurrenceResponseDto[];
}
class ReasonDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Correção solicitada.',
  })
  @IsOptional()
  @IsString()
  reason?: string | null;
}

@ApiTags('fixed-bills')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'fixed-bills', version: '1' })
export class FixedBillsController {
  constructor(private readonly service: FixedBillsService) {}
  @Get()
  @ApiOperation({ summary: 'Lista configurações de contas fixas' })
  @ApiOkResponse({ type: [FixedBillResponseDto] })
  list(@CurrentUserId() uid: string) {
    return this.service.listAll(uid);
  }
  @Get('page')
  @ApiOperation({
    summary: 'Lista contas fixas com paginação sem alterar a rota legada',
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
  @ApiOkResponse({ type: FixedBillPageDto })
  listPage(
    @CurrentUserId() uid: string,
    @Query() query: FixedBillsPageQueryDto,
  ) {
    return this.service.listPage(uid, query);
  }
  @Post()
  @ApiOperation({ summary: 'Cria configuração de conta fixa' })
  @ApiCreatedResponse({ type: FixedBillResponseDto })
  create(@CurrentUserId() uid: string, @Body() dto: CreateFixedBillDto) {
    return this.service.create(uid, dto);
  }
  @Put(':id')
  @ApiOperation({ summary: 'Atualiza configuração de conta fixa' })
  @ApiOkResponse({ type: FixedBillResponseDto })
  update(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FixedBillUpdateDto,
  ) {
    return this.service.update(uid, id, dto);
  }
  @Post(':id/deactivate')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Desativa configuração sem apagar ocorrências' })
  @ApiBody({ type: ReasonDto, required: false })
  @ApiNoContentResponse()
  deactivate(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: ReasonDto,
  ) {
    return this.service.deactivate(uid, id, dto?.reason);
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Exclui configuração somente se não houver ocorrências',
  })
  @ApiBody({ type: ReasonDto, required: false })
  @ApiNoContentResponse()
  delete(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: ReasonDto,
  ) {
    return this.service.deleteIfUnused(uid, id, dto?.reason);
  }
}

@ApiTags('fixed-bill-occurrences')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'fixed-bill-occurrences', version: '1' })
export class FixedBillOccurrencesController {
  constructor(private readonly service: FixedBillsService) {}
  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Gera ocorrências de contas fixas para uma competência',
  })
  @ApiOkResponse({ schema: { type: 'integer' } })
  generate(@CurrentUserId() uid: string, @Body() dto: MonthDto) {
    return this.service.generateForMonth(uid, dto.month);
  }
  @Get()
  @ApiOperation({ summary: 'Lista ocorrências de contas fixas da competência' })
  @ApiOkResponse({ type: [OccurrenceResponseDto] })
  list(@CurrentUserId() uid: string, @Query() dto: MonthDto) {
    return this.service.listForMonth(uid, dto.month);
  }
  @Get('page')
  @ApiOperation({ summary: 'Lista ocorrências mensais com paginação aditiva' })
  @ApiOkResponse({ type: OccurrencePageDto })
  listPage(
    @CurrentUserId() uid: string,
    @Query() dto: FixedBillOccurrencesPageQueryDto,
  ) {
    return this.service.listForMonthPage(uid, dto.month, dto);
  }
  @Post(':id/payments')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Paga uma ocorrência e cria uma despesa' })
  @ApiNoContentResponse()
  pay(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PayFixedBillDto,
  ) {
    return this.service.pay(uid, id, dto);
  }
  @Post(':id/undo-payment')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Desfaz pagamento logicamente e restaura ocorrência pendente',
  })
  @ApiBody({ type: FixedBillActionReasonDto, required: false })
  @ApiNoContentResponse()
  undo(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: FixedBillActionReasonDto,
  ) {
    return this.service.undoPayment(uid, id, dto?.reason);
  }
}

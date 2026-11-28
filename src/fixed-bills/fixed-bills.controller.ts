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
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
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

class FixedBillResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty({ type: 'integer', format: 'int64' })
  estimatedAmountCents!: number;
  @ApiPropertyOptional({ nullable: true }) expectedDay!: number | null;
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
class OccurrenceResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ format: 'uuid' }) fixedBillId!: string;
  @ApiProperty({ format: 'date' }) periodMonth!: string;
  @ApiProperty({ type: 'integer', format: 'int64' })
  reservedAmountCents!: number;
  @ApiPropertyOptional({ type: 'integer', format: 'int64', nullable: true })
  actualAmountCents!: number | null;
  @ApiProperty({ enum: ['PENDING', 'PAID', 'CANCELLED'] }) status!: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  paymentTransactionId!: string | null;
  @ApiPropertyOptional({ format: 'date-time', nullable: true }) paidAt!:
    | string
    | null;
  @ApiProperty() nameSnapshot!: string;
  @ApiProperty({ format: 'uuid' }) categoryIdSnapshot!: string;
}
class ReasonDto {
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() reason?:
    | string
    | null;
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
  async generate(
    @CurrentUserId() uid: string,
    @Body() dto: MonthDto,
    @Res() response: Response,
  ): Promise<void> {
    const generated = await this.service.generateForMonth(uid, dto.month);
    response.json(generated);
  }
  @Get()
  @ApiOperation({ summary: 'Lista ocorrências de contas fixas da competência' })
  @ApiOkResponse({ type: [OccurrenceResponseDto] })
  list(@CurrentUserId() uid: string, @Query() dto: MonthDto) {
    return this.service.listForMonth(uid, dto.month);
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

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
  ActiveReserveQueryDto,
  CreateReserveDto,
  CorrectReserveMovementDto,
  ReserveActionDto,
  ReserveMovementDto,
  UpdateReserveDto,
} from './dto/reserve.dto';
import { ReservesService } from './reserves.service';
import { ReservesPageQueryDto } from './dto/reserves-page-query.dto';
import { ReserveMovementsPageQueryDto } from './dto/reserve-movements-page-query.dto';

class ReserveResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  description!: string | null;
  @ApiPropertyOptional({ type: 'integer', format: 'int64', nullable: true })
  targetAmountCents!: number | null;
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
class ReserveSummaryResponseDto extends ReserveResponseDto {
  @ApiProperty({ type: 'integer', format: 'int64' }) balanceCents!: number;
  @ApiProperty({ type: () => [MovementResponseDto] })
  movements!: MovementResponseDto[];
}
class ReservePageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 })
  page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 })
  total!: number;
  @ApiProperty({ type: [ReserveSummaryResponseDto] })
  entries!: ReserveSummaryResponseDto[];
}
class ReserveMovementPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: () => [MovementResponseDto] })
  entries!: MovementResponseDto[];
}
class MovementResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) reserveId!: string;
  @ApiProperty({ enum: ['ADD', 'USE', 'RELEASE'] })
  movementType!: 'ADD' | 'USE' | 'RELEASE';
  @ApiProperty({ type: 'integer', format: 'int64' }) amountCents!: number;
  @ApiProperty({ format: 'date' }) movementDate!: string;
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
class ReserveActionBodyDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}

@ApiTags('reserves')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'reserves', version: '1' })
export class ReservesController {
  constructor(private readonly service: ReservesService) {}
  @Get()
  @ApiOperation({ summary: 'Lista reservas do usuário autenticado' })
  @ApiOkResponse({ type: [ReserveSummaryResponseDto] })
  list(@CurrentUserId() uid: string, @Query() query: ActiveReserveQueryDto) {
    return this.service.list(
      uid,
      query.active === undefined ? undefined : query.active === 'true',
    );
  }
  @Get('page')
  @ApiOperation({
    summary: 'Lista reservas com paginação sem alterar a rota legada',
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
  @ApiOkResponse({ type: ReservePageDto })
  listPage(@CurrentUserId() uid: string, @Query() query: ReservesPageQueryDto) {
    return this.service.listPage(
      uid,
      query,
      query.active === undefined ? undefined : query.active === 'true',
    );
  }
  @Post()
  @ApiOperation({ summary: 'Cria reserva' })
  @ApiCreatedResponse({ type: ReserveResponseDto })
  create(@CurrentUserId() uid: string, @Body() dto: CreateReserveDto) {
    return this.service.create(uid, dto);
  }
  @Patch(':id')
  @ApiOperation({ summary: 'Atualiza metadados da reserva' })
  @ApiOkResponse({ type: ReserveResponseDto })
  update(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReserveDto,
  ) {
    return this.service.update(uid, id, dto);
  }
  @Post(':id/archive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  archive(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.archive(uid, id);
  }
  @Post(':id/reactivate')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  reactivate(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.reactivate(uid, id);
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  delete(@CurrentUserId() uid: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.delete(uid, id);
  }
  @Post(':id/movements/add')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ type: ReserveMovementDto })
  @ApiNoContentResponse()
  add(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReserveMovementDto,
  ) {
    return this.service.add(uid, id, dto);
  }
  @Post(':id/movements/release')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ type: ReserveMovementDto })
  @ApiNoContentResponse()
  release(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReserveMovementDto,
  ) {
    return this.service.release(uid, id, dto);
  }
  @Get(':id/movements')
  @ApiOkResponse({ type: [MovementResponseDto] })
  movements(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.movements(uid, id);
  }

  @Get(':id/movements/page')
  @ApiOperation({
    summary: 'Lista movimentos da reserva com paginação aditiva',
  })
  @ApiOkResponse({ type: ReserveMovementPageDto })
  movementsPage(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ReserveMovementsPageQueryDto,
  ) {
    return this.service.movementsPage(uid, id, query);
  }
}

@ApiTags('reserve-movements')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'reserves/movements', version: '1' })
export class ReserveMovementsController {
  constructor(private readonly service: ReservesService) {}
  @Patch(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Corrige movimento ADD ou RELEASE preservando auditoria',
  })
  @ApiNoContentResponse()
  correct(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectReserveMovementDto,
  ) {
    return this.service.correct(uid, id, dto);
  }
  @Post(':id/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ type: ReserveActionBodyDto, required: false })
  @ApiNoContentResponse()
  cancel(
    @CurrentUserId() uid: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: ReserveActionDto,
  ) {
    return this.service.cancel(uid, id, dto?.reason);
  }
}

import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { FinancialChangeLogQueryDto } from './dto/financial-change-log-query.dto';
import { FinancialChangeLogService } from './financial-change-log.service';

class FinancialChangeLogEntryDto {
  @ApiProperty() id!: string;
  @ApiProperty() entityType!: string;
  @ApiProperty() entityId!: string;
  @ApiProperty({
    description: 'Texto livre armazenado pelo domínio PostgreSQL.',
  })
  action!: string;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true })
  beforeData!: Record<string, unknown> | null;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true })
  afterData!: Record<string, unknown> | null;
  @ApiProperty({ type: String, nullable: true, example: null }) reason!:
    | string
    | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

class FinancialChangeLogPageDto {
  @ApiProperty({ type: [FinancialChangeLogEntryDto] })
  entries!: FinancialChangeLogEntryDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

@ApiTags('financial-change-log')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'financial-change-log', version: '1' })
export class FinancialChangeLogController {
  constructor(private readonly log: FinancialChangeLogService) {}

  @Get()
  @ApiOperation({
    summary: 'Consulta histórico de alterações financeiras (somente leitura)',
  })
  @ApiQuery({
    name: 'entityType',
    required: false,
    description: 'Valor textual, sem enum restritivo.',
  })
  @ApiQuery({ name: 'entityId', required: false, format: 'uuid' })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    minimum: 0,
    default: 0,
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    default: 25,
  })
  @ApiOkResponse({ type: FinancialChangeLogPageDto })
  list(
    @CurrentUserId() userId: string,
    @Query() query: FinancialChangeLogQueryDto,
  ) {
    return this.log.list(userId, query);
  }
}

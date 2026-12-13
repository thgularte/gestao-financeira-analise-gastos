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
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ActiveQueryDto } from '../common/dto/active-query.dto';
import { IncomeSourceResponseDto } from '../common/openapi/phase1-response.dto';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { CreateIncomeSourceDto } from './dto/create-income-source.dto';
import { UpdateIncomeSourceDto } from './dto/update-income-source.dto';
import { IncomeSourcesService } from './income-sources.service';
import { IncomeSourcePageDto } from './dto/income-source-page.dto';
import { IncomeSourcePageQueryDto } from './dto/income-source-page-query.dto';

@ApiTags('income-sources')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'income-sources', version: '1' })
export class IncomeSourcesController {
  constructor(private readonly sources: IncomeSourcesService) {}

  @Get()
  @ApiQuery({ name: 'active', required: false, enum: ['true', 'false'] })
  @ApiOkResponse({ type: IncomeSourceResponseDto, isArray: true })
  list(@CurrentUserId() userId: string, @Query() query: ActiveQueryDto) {
    return this.sources.list(userId, query.active === 'true');
  }

  @Get('page')
  @ApiOperation({
    summary: 'Lista fontes de renda com paginação sem alterar a rota legada',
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
  @ApiOkResponse({ type: IncomeSourcePageDto })
  listPage(
    @CurrentUserId() userId: string,
    @Query() query: IncomeSourcePageQueryDto,
  ) {
    return this.sources.listPage(userId, query, query.active === 'true');
  }
  @Post()
  @ApiCreatedResponse({ type: IncomeSourceResponseDto })
  create(@CurrentUserId() userId: string, @Body() dto: CreateIncomeSourceDto) {
    return this.sources.create(userId, dto);
  }
  @Patch(':id')
  @ApiOkResponse({ type: IncomeSourceResponseDto })
  update(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateIncomeSourceDto,
  ) {
    return this.sources.update(userId, id, dto);
  }
  @Post(':id/archive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({
    summary: 'Arquiva a fonte preservando referências históricas',
  })
  archive(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sources.archive(userId, id);
  }
  @Post(':id/reactivate')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  reactivate(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sources.reactivate(userId, id);
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Exclui somente fonte sem referências.',
  })
  delete(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sources.deleteIfUnused(userId, id);
  }
}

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
import { CategoryResponseDto } from '../common/openapi/phase1-response.dto';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('categories')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'categories', version: '1' })
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiQuery({ name: 'active', required: false, enum: ['true', 'false'] })
  @ApiOkResponse({ type: CategoryResponseDto, isArray: true })
  list(@CurrentUserId() userId: string, @Query() query: ActiveQueryDto) {
    return this.categories.list(userId, query.active === 'true');
  }
  @Post()
  @ApiCreatedResponse({ type: CategoryResponseDto })
  create(@CurrentUserId() userId: string, @Body() dto: CreateCategoryDto) {
    return this.categories.create(userId, dto);
  }
  @Patch(':id')
  @ApiOkResponse({ type: CategoryResponseDto })
  update(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categories.update(userId, id, dto);
  }
  @Post(':id/archive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Arquiva a categoria preservando o histórico' })
  archive(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.categories.archive(userId, id);
  }
  @Post(':id/reactivate')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  reactivate(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.categories.reactivate(userId, id);
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Exclui somente categoria não utilizada.',
  })
  delete(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.categories.deleteIfUnused(userId, id);
  }
}

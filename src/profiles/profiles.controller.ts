import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { CreateProfileDto } from './dto/create-profile.dto';
import { ProfileResponseDto } from '../common/openapi/phase1-response.dto';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { ProfilesRepository } from './profiles.repository';

@ApiTags('profile')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'me/profile', version: '1' })
export class ProfilesController {
  constructor(private readonly profiles: ProfilesRepository) {}

  @Get()
  @ApiOperation({ summary: 'Retorna o perfil do usuário autenticado ou null' })
  @ApiOkResponse({
    type: ProfileResponseDto,
    description: 'Profile ou null quando ainda não foi criado.',
  })
  async get(
    @CurrentUserId() userId: string,
    @Res() response: Response,
  ): Promise<void> {
    const profile = await this.profiles.findCurrent(userId);
    response.status(HttpStatus.OK).json(profile);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Cria perfil; se já existir, retorna o existente' })
  @ApiCreatedResponse({ type: ProfileResponseDto })
  create(@CurrentUserId() userId: string, @Body() dto: CreateProfileDto) {
    return this.profiles.createIfMissing(userId, dto.name);
  }
}

import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiOkResponse,
} from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { DatabaseService } from '../common/database/database.service';
import { ApiErrorEnvelopeDto } from '../common/openapi/phase1-response.dto';

@ApiTags('health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Liveness do processo' })
  @ApiOkResponse({ schema: { example: { status: 'ok' } } })
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @Public()
  @ApiOperation({ summary: 'Prontidão com consulta real ao PostgreSQL' })
  @ApiOkResponse({ schema: { example: { status: 'ok', database: 'ok' } } })
  @ApiServiceUnavailableResponse({
    type: ApiErrorEnvelopeDto,
    description: 'PostgreSQL indisponível.',
  })
  async ready() {
    try {
      await this.database.query('SELECT 1');
      return { status: 'ok', database: 'ok' };
    } catch {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'O banco de dados está indisponível.',
      });
    }
  }
}

import { Module } from '@nestjs/common';

@Module({ controllers: [HealthController] })
export class HealthModule {}

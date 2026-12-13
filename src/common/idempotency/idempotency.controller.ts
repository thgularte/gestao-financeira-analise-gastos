import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../decorators/current-user-id.decorator';
import { DatabaseService } from '../database/database.service';
import { createHash } from 'node:crypto';

type IdempotencyResultRow = {
  response_status: number | null;
  response_body: string | null;
  response_has_body: boolean | null;
  expires_at: Date | null;
};

@ApiTags('idempotency')
@ApiBearerAuth()
@Controller({ path: 'idempotency', version: '1' })
export class IdempotencyController {
  constructor(private readonly database: DatabaseService) {}

  @Get(':key')
  @ApiOperation({ summary: 'Consulta o resultado de uma intenção financeira' })
  @ApiOkResponse({
    description:
      'Estado e resposta armazenada, isolados pelo usuário autenticado.',
  })
  async getResult(
    @CurrentUserId() userId: string,
    @Param('key', ParseUUIDPipe) key: string,
  ) {
    const keyHash = createHash('sha256')
      .update(key.toLowerCase())
      .digest('hex');
    const result = await this.database.withUserTransaction(
      userId,
      async (client) => {
        await client.query(
          `UPDATE public.api_idempotency_keys
         SET response_body = NULL, response_has_body = false
         WHERE user_id = $1 AND expires_at <= statement_timestamp()
           AND response_body IS NOT NULL`,
          [userId],
        );
        return client.query<IdempotencyResultRow>(
          `SELECT response_status, response_body, response_has_body, expires_at
       FROM public.api_idempotency_keys
       WHERE user_id = $1 AND key_hash = $2
       ORDER BY created_at DESC LIMIT 2`,
          [userId, keyHash],
        );
      },
    );
    if (result.rowCount === 0) return { state: 'UNKNOWN' as const };
    if (result.rowCount !== 1) {
      throw new NotFoundException({ code: 'IDEMPOTENCY_KEY_AMBIGUOUS' });
    }
    const row = result.rows[0];
    if (!row.expires_at || Date.now() >= new Date(row.expires_at).getTime()) {
      return { state: 'EXPIRED' as const };
    }
    if (!row.response_status || row.response_has_body === null) {
      return { state: 'PENDING' as const };
    }
    return {
      state: 'COMPLETED' as const,
      status: row.response_status,
      hasBody: row.response_has_body,
      body:
        row.response_has_body && row.response_body !== null
          ? (JSON.parse(row.response_body) as unknown)
          : null,
    };
  }
}

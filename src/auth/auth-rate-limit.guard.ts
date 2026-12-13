import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../common/database/database.service';

type AuthRequest = {
  baseUrl?: string;
  route?: { path?: string };
  path?: string;
  socket?: { remoteAddress?: string };
};

type RateLimitRow = { request_count: number };

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const route =
      `${request.baseUrl ?? ''}${request.route?.path ?? request.path ?? ''}`.replace(
        /\/v\d+(?=\/|$)/,
        '',
      );
    const address = request.socket?.remoteAddress ?? 'unknown';
    const bucketKey = createHash('sha256')
      .update(`${route}\0${address}`)
      .digest('hex');
    const configured = this.config.get<number>('AUTH_RATE_LIMIT_PER_MINUTE');
    const testDefault =
      this.config.get<string>('NODE_ENV') === 'test' ? 1000 : 10;
    const limit =
      Number.isInteger(configured) && (configured as number) > 0
        ? (configured as number)
        : testDefault;

    const result = await this.database.query<RateLimitRow>(
      `WITH expired AS (
         DELETE FROM public.api_rate_limit_buckets
         WHERE updated_at < statement_timestamp() - interval '1 day'
       )
       INSERT INTO public.api_rate_limit_buckets
         (bucket_key, window_started_at, request_count, updated_at)
       VALUES ($1, statement_timestamp(), 1, statement_timestamp())
       ON CONFLICT (bucket_key) DO UPDATE SET
         window_started_at = CASE
           WHEN api_rate_limit_buckets.window_started_at <= statement_timestamp() - interval '1 minute'
             THEN statement_timestamp()
           ELSE api_rate_limit_buckets.window_started_at
         END,
         request_count = CASE
           WHEN api_rate_limit_buckets.window_started_at <= statement_timestamp() - interval '1 minute'
             THEN 1
           ELSE api_rate_limit_buckets.request_count + 1
         END,
         updated_at = statement_timestamp()
       RETURNING request_count`,
      [bucketKey],
    );

    if (result.rows[0].request_count > limit) {
      throw new HttpException(
        {
          code: 'RATE_LIMITED',
          message: 'Limite de tentativas temporariamente excedido.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}

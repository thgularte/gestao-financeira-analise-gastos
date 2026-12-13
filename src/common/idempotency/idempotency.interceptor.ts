import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { createHash as nodeCreateHash } from 'node:crypto';
import { lastValueFrom, Observable } from 'rxjs';
import { DatabaseService } from '../database/database.service';

type AuthenticatedRequest = {
  user?: { id?: string };
  method: string;
  baseUrl?: string;
  route?: { path?: string };
  originalUrl?: string;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
};

type StoredResponse = {
  request_hash: string;
  request_hash_version: number;
  response_status: number | null;
  response_body: string | null;
  response_has_body: boolean | null;
  completed_at: Date | null;
  expires_at: Date | null;
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, child]) => [key, canonicalize(child)]),
    );
  }
  return value;
}

function sha256(value: string): string {
  return nodeCreateHash('sha256').update(value).digest('hex');
}

const expiredKey = Symbol('expired-idempotency-key');

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly database: DatabaseService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<{
      statusCode: number;
      status(code: number): unknown;
      setHeader(name: string, value: string): void;
      headersSent?: boolean;
    }>();
    const method = request.method.toUpperCase();
    const rawKey = request.headers['idempotency-key'];
    const userId = request.user?.id;

    if (!userId || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      return next.handle();
    }
    if (rawKey === undefined) {
      return new Observable((subscriber) => {
        void this.database
          .withUserTransaction(userId, async (client) => {
            await client.query(
              'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 98123))',
              [userId],
            );
            return lastValueFrom(next.handle() as Observable<unknown>, {
              defaultValue: undefined,
            });
          })
          .then((result) => {
            if (!subscriber.closed) {
              if (result !== undefined) {
                response.setHeader(
                  'Content-Type',
                  'application/json; charset=utf-8',
                );
              }
              subscriber.next(result);
              subscriber.complete();
            }
          })
          .catch((error: unknown) => {
            if (!subscriber.closed) subscriber.error(error);
          });
      });
    }
    const key = typeof rawKey === 'string' ? rawKey : '';
    if (
      !/^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(
        key,
      )
    ) {
      throw new HttpException({ code: 'INVALID_IDEMPOTENCY_KEY' }, 400);
    }

    const routePath =
      `${request.baseUrl ?? ''}${request.route?.path ?? request.originalUrl ?? ''}`.replace(
        /\/v\d+(?=\/|$)/,
        '',
      );
    const operationId = `${method.toLowerCase()}:${routePath}`;
    const requestHash = sha256(
      JSON.stringify(
        canonicalize({
          version: 1,
          operationId,
          method,
          pathParams: request.params ?? {},
          query: request.query ?? {},
          body: request.body ?? null,
        }),
      ),
    );
    const keyHash = sha256(key.toLowerCase());

    return new Observable((subscriber) => {
      void this.database
        .withUserTransaction(userId, async (client) => {
          await client.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 98123))',
            [userId],
          );
          const inserted = await client.query(
            `INSERT INTO public.api_idempotency_keys
             (user_id, operation_id, key_hash, request_hash, request_hash_version)
           VALUES ($1, $2, $3, $4, 1)
           ON CONFLICT (user_id, operation_id, key_hash) DO NOTHING
           RETURNING key_hash`,
            [userId, operationId, keyHash, requestHash],
          );

          if (inserted.rowCount === 0) {
            const existing = await client.query<StoredResponse>(
              `SELECT request_hash, request_hash_version, response_status,
                    response_body, response_has_body, completed_at, expires_at
             FROM public.api_idempotency_keys
             WHERE user_id = $1 AND operation_id = $2 AND key_hash = $3`,
              [userId, operationId, keyHash],
            );
            const row = existing.rows[0];
            if (
              !row ||
              row.request_hash !== requestHash ||
              row.request_hash_version !== 1
            ) {
              throw new HttpException(
                { code: 'IDEMPOTENCY_KEY_CONFLICT' },
                409,
              );
            }
            if (
              !row.completed_at ||
              !row.expires_at ||
              !row.response_status ||
              row.response_has_body === null ||
              (!row.response_has_body && row.response_body !== null)
            ) {
              throw new HttpException(
                { code: 'IDEMPOTENCY_RESULT_UNAVAILABLE' },
                409,
              );
            }
            response.setHeader('Idempotency-Key-Replayed', 'true');
            if (Date.now() >= new Date(row.expires_at).getTime()) {
              await client.query(
                `UPDATE public.api_idempotency_keys
               SET response_body = NULL, response_has_body = false
               WHERE user_id = $1 AND operation_id = $2 AND key_hash = $3`,
                [userId, operationId, keyHash],
              );
              return expiredKey;
            }
            response.status(row.response_status);
            return row.response_has_body
              ? (JSON.parse(row.response_body as string) as unknown)
              : undefined;
          }

          const result = await lastValueFrom(
            next.handle() as Observable<unknown>,
            {
              defaultValue: undefined,
            },
          );
          const status = response.statusCode;
          if (status < 200 || status >= 300) {
            throw new HttpException(
              { code: 'IDEMPOTENCY_SUCCESS_STATUS_REQUIRED' },
              500,
            );
          }
          const hasBody = status !== 204 && result !== undefined;
          const body = hasBody ? JSON.stringify(result) : null;
          await client.query(
            `UPDATE public.api_idempotency_keys
           SET response_status = $4, response_body = $5, response_has_body = $6,
               completed_at = statement_timestamp(), expires_at = statement_timestamp() + interval '24 hours'
           WHERE user_id = $1 AND operation_id = $2 AND key_hash = $3`,
            [userId, operationId, keyHash, status, body, hasBody],
          );
          return hasBody ? (JSON.parse(body as string) as unknown) : undefined;
        })
        .then((result) => {
          if (!subscriber.closed) {
            if (result === expiredKey) {
              subscriber.error(
                new HttpException({ code: 'IDEMPOTENCY_KEY_EXPIRED' }, 409),
              );
              return;
            }
            if (result !== undefined) {
              response.setHeader(
                'Content-Type',
                'application/json; charset=utf-8',
              );
            }
            subscriber.next(result);
            subscriber.complete();
          }
        })
        .catch((error: unknown) => {
          if (!subscriber.closed) subscriber.error(error);
        });
    });
  }
}

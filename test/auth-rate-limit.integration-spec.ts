import { ExecutionContext, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import { AuthRateLimitGuard } from '../src/auth/auth-rate-limit.guard';
import { DatabaseModule } from '../src/common/database/database.module';
import { DatabaseService } from '../src/common/database/database.service';

describe('SPEC-02 PostgreSQL auth rate limit', () => {
  let database: DatabaseService;
  let guard: AuthRateLimitGuard;
  let module: import('@nestjs/testing').TestingModule;
  const address = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const signInBucket = createHash('sha256')
    .update(`/api/auth/sign-in\0${address}`)
    .digest('hex');
  const refreshBucket = createHash('sha256')
    .update(`/api/auth/refresh\0${address}`)
    .digest('hex');

  function context(path: string) {
    const request = {
      baseUrl: '/api/v1/auth',
      route: { path },
      socket: { remoteAddress: address },
    };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  beforeAll(async () => {
    if (process.env.DATABASE_NAME !== 'db_finance_app_teste') {
      throw new Error('Requires db_finance_app_teste');
    }
    const config = {
      get: (key: string) =>
        key === 'AUTH_RATE_LIMIT_PER_MINUTE' ? 2 : undefined,
    } as unknown as ConfigService;
    module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule],
      providers: [
        AuthRateLimitGuard,
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    database = module.get(DatabaseService);
    guard = module.get(AuthRateLimitGuard);
    const identity = await database.query<{ db: string; addr: string }>(
      'SELECT current_database() db, inet_server_addr()::text addr',
    );
    expect(identity.rows[0].db).toBe('db_finance_app_teste');
    expect(['::1/128', '127.0.0.1/32']).toContain(identity.rows[0].addr);
  });

  afterAll(async () => {
    if (database) {
      await database.query(
        'DELETE FROM public.api_rate_limit_buckets WHERE bucket_key = ANY($1::char(64)[])',
        [[signInBucket, refreshBucket]],
      );
    }
    await module?.close();
  });

  it('limits sign-in per IP, returns 429 and keeps refresh in its independent bucket', async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 5 }, () => guard.canActivate(context('/sign-in'))),
    );
    expect(
      attempts.filter((attempt) => attempt.status === 'fulfilled'),
    ).toHaveLength(2);
    const rejected = attempts.filter(
      (attempt) => attempt.status === 'rejected',
    );
    expect(rejected).toHaveLength(3);
    for (const attempt of rejected) {
      if (attempt.status === 'rejected') {
        expect(attempt.reason).toBeInstanceOf(HttpException);
        if (attempt.reason instanceof HttpException) {
          expect(attempt.reason.getStatus()).toBe(429);
          const body = attempt.reason.getResponse();
          expect(
            body && typeof body === 'object' && 'code' in body
              ? body.code
              : null,
          ).toBe('RATE_LIMITED');
        }
      }
    }
    await expect(guard.canActivate(context('/refresh'))).resolves.toBe(true);
    const counts = await database.query<{ sign_in: number; refresh: number }>(
      `SELECT
         (SELECT request_count FROM public.api_rate_limit_buckets WHERE bucket_key=$1) sign_in,
         (SELECT request_count FROM public.api_rate_limit_buckets WHERE bucket_key=$2) refresh`,
      [signInBucket, refreshBucket],
    );
    expect(counts.rows[0]).toEqual({ sign_in: 5, refresh: 1 });
  });
});

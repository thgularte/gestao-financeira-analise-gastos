import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient, QueryResult, types } from 'pg';

type TransactionContext = {
  userId: string;
  client: PoolClient;
  active: boolean;
  rollbackOnly: boolean;
  failure?: unknown;
};

export class CommitOutcomeUnknownError extends Error {
  readonly code = 'COMMIT_OUTCOME_UNKNOWN';

  constructor(cause: unknown) {
    super(
      'The database connection failed while committing. Retry only with the same idempotency key.',
      { cause },
    );
    this.name = 'CommitOutcomeUnknownError';
  }
}

class TransactionAbortedError extends Error {
  constructor(cause: unknown) {
    super(
      'The transaction was marked for rollback by a failed nested operation.',
      {
        cause,
      },
    );
    this.name = 'TransactionAbortedError';
  }
}

// PostgreSQL DATE represents a civil date, not an instant. Keep it as YYYY-MM-DD
// so node-postgres does not apply the process timezone during serialization.
types.setTypeParser(1082, (value) => value);

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;
  private readonly transactionContext =
    new AsyncLocalStorage<TransactionContext>();

  constructor(config: ConfigService) {
    const port = Number(config.get<string>('DATABASE_PORT', '5432'));
    const max = Number(config.get<string>('DATABASE_POOL_MAX', '10'));
    this.pool = new Pool({
      host: config.getOrThrow<string>('DATABASE_HOST'),
      port,
      database: config.getOrThrow<string>('DATABASE_NAME'),
      user: config.getOrThrow<string>('DATABASE_USER'),
      password: config.get<string>('DATABASE_PASSWORD') ?? '',
      ssl: config.get<string>('DATABASE_SSL', 'false') === 'true',
      max,
      application_name: 'finance-api',
    });
    this.pool.on('error', (error) =>
      this.logger.error('Unexpected idle PostgreSQL client error', error.stack),
    );
  }

  async onModuleInit() {
    // Database reachability is reported by /health/ready, not during bootstrap.
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }

  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    const context = this.transactionContext.getStore();
    if (context) {
      if (!context.active) {
        throw new Error('The transaction context is no longer active.');
      }
      return context.client.query<T>(sql, params);
    }
    return this.pool.query<T>(sql, params);
  }

  async withUserTransaction<T>(
    userId: string,
    callback: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const current = this.transactionContext.getStore();
    if (current) {
      if (!current.active) {
        throw new Error('The transaction context is no longer active.');
      }
      if (current.userId !== userId) {
        const error = new Error(
          'A nested transaction cannot change the authenticated user.',
        );
        current.rollbackOnly = true;
        current.failure ??= error;
        throw error;
      }

      try {
        return await callback(current.client);
      } catch (error) {
        current.rollbackOnly = true;
        current.failure ??= error;
        throw error;
      }
    }

    const client = await this.pool.connect();
    let context: TransactionContext | undefined;
    let commitStarted = false;
    let releaseError: Error | undefined;
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        userId,
      ]);

      context = {
        userId,
        client: this.trackQueries(client, (error) => {
          if (context) {
            context.rollbackOnly = true;
            context.failure ??= error;
          }
        }),
        active: true,
        rollbackOnly: false,
      };

      return await this.transactionContext.run(context, async () => {
        const result = await callback(context!.client);
        if (context!.rollbackOnly) {
          throw new TransactionAbortedError(context!.failure);
        }

        commitStarted = true;
        try {
          await client.query('COMMIT');
        } catch (error) {
          releaseError =
            error instanceof Error ? error : new Error(String(error));
          throw new CommitOutcomeUnknownError(error);
        }
        return result;
      });
    } catch (error) {
      if (context) context.active = false;
      if (!commitStarted) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          releaseError =
            rollbackError instanceof Error
              ? rollbackError
              : new Error(String(rollbackError));
          this.logger.error('PostgreSQL rollback failed', rollbackError);
        }
      }
      throw error;
    } finally {
      if (context) context.active = false;
      client.release(releaseError);
    }
  }

  private trackQueries(
    client: PoolClient,
    onQueryFailure: (error: unknown) => void,
  ): PoolClient {
    return new Proxy(client, {
      get(target, property) {
        if (property === 'query') {
          return (...args: unknown[]) => {
            try {
              const query = Reflect.get(target, property, target) as (
                ...queryArgs: unknown[]
              ) => unknown;
              const result: unknown = Reflect.apply(query, target, args);
              const then =
                result !== null &&
                (typeof result === 'object' || typeof result === 'function')
                  ? (result as { then?: unknown }).then
                  : undefined;
              if (typeof then === 'function') {
                return Promise.resolve(result).catch((error: unknown) => {
                  onQueryFailure(error);
                  throw error;
                });
              }
              return result;
            } catch (error) {
              onQueryFailure(error);
              throw error;
            }
          };
        }

        const value = Reflect.get(target, property, target) as unknown;
        if (typeof value !== 'function') return value;
        const bound: unknown = value.bind(target);
        return bound;
      },
    });
  }
}

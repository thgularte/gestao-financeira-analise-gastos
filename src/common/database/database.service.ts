import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient, QueryResult, types } from 'pg';

// PostgreSQL DATE represents a civil date, not an instant. Keep it as YYYY-MM-DD
// so node-postgres does not apply the process timezone during serialization.
types.setTypeParser(1082, (value) => value);

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;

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
    return this.pool.query<T>(sql, params);
  }

  async withUserTransaction<T>(
    userId: string,
    callback: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        userId,
      ]);
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        this.logger.error('PostgreSQL rollback failed', rollbackError);
      }
      throw error;
    } finally {
      client.release();
    }
  }
}

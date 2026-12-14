import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

type MigrationTargetGuard = {
  isAuthorizedMigrationTarget: (
    database: string,
    address: string | null,
    environment: NodeJS.ProcessEnv,
  ) => boolean;
};

const backendRequire = createRequire(resolve(__dirname, '../package.json'));
const migrationTargetGuard = backendRequire(
  './scripts/migration-target.cjs',
) as MigrationTargetGuard;

export default async function integrationDatabasePreflight(): Promise<void> {
  dotenv.config({ quiet: true });

  process.env.DATABASE_HOST ??= 'localhost';
  process.env.DATABASE_PORT ??= '5432';
  process.env.DATABASE_USER ??= 'postgres';
  process.env.DATABASE_PASSWORD ??= '';
  process.env.DATABASE_SSL ??= 'false';

  if (process.env.DATABASE_NAME !== 'db_finance_app_teste') {
    throw new Error(
      'Integration tests require DATABASE_NAME=db_finance_app_teste; refusing to connect.',
    );
  }

  const host = process.env.DATABASE_HOST;
  const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1']);
  const githubServiceConfigured =
    process.env.GITHUB_ACTIONS === 'true' &&
    Boolean(process.env.GITHUB_RUN_ID) &&
    process.env.FINANCE_APP_CI_POSTGRES_SERVICE === 'postgres' &&
    host === 'localhost';
  if (!loopbackHosts.has(host) && !githubServiceConfigured) {
    throw new Error(
      'Integration tests only accept the local PostgreSQL test database or the explicitly configured GitHub Actions service.',
    );
  }

  const client = new Client({
    host,
    port: Number(process.env.DATABASE_PORT),
    database: process.env.DATABASE_NAME,
    user: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
    ssl: process.env.DATABASE_SSL === 'true',
    connectionTimeoutMillis: 5000,
    application_name: 'finance-api-integration-preflight',
  });

  try {
    await client.connect();
  } catch (error) {
    let code = 'unknown';
    if (error && typeof error === 'object' && 'code' in error) {
      const candidate = (error as { code?: unknown }).code;
      if (typeof candidate === 'string') code = candidate;
    }
    throw new Error(
      `Integration database preflight connection failed (${code}).`,
    );
  }

  try {
    const result = await client.query(
      `SELECT current_database() AS database, inet_server_addr()::text AS address,
              inet_server_port() AS port, current_setting('server_version') AS server_version`,
    );
    const target = result.rows[0] as {
      database: string;
      address: string | null;
      port: number;
      server_version: string;
    };
    const address = target.address?.split('/')[0] ?? null;

    if (
      !migrationTargetGuard.isAuthorizedMigrationTarget(
        target.database,
        address,
        process.env,
      )
    ) {
      throw new Error(
        `Integration tests refused effective database target ${target.database} at ${address}:${target.port}.`,
      );
    }

    process.stdout.write(
      `Integration database preflight passed: ${target.database} at ${address}:${target.port} (PostgreSQL ${target.server_version}).\n`,
    );
  } finally {
    await client.end();
  }
}

import 'dotenv/config';

if (process.env.DATABASE_NAME !== 'db_finance_app_teste') {
  throw new Error(
    'Integration tests require DATABASE_NAME=db_finance_app_teste; refusing to connect.',
  );
}

process.env.JWT_SECRET ??=
  'phase-one-integration-secret-with-more-than-32-characters';
process.env.DATABASE_POOL_MAX = '1';
process.env.DATABASE_HOST ??= 'localhost';
process.env.DATABASE_PORT ??= '5432';
process.env.DATABASE_USER ??= 'postgres';
process.env.DATABASE_PASSWORD ??= '';
process.env.DATABASE_SSL ??= 'false';

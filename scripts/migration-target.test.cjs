const test = require('node:test');
const assert = require('node:assert/strict');
const { isAuthorizedMigrationTarget } = require('./migration-target.cjs');

test('accepts only the named test database on a loopback PostgreSQL server locally', () => {
  assert.equal(isAuthorizedMigrationTarget('db_finance_app_teste', '::1/128', {}), true);
  assert.equal(isAuthorizedMigrationTarget('db_finance_app', '::1/128', {}), false);
  assert.equal(isAuthorizedMigrationTarget('db_finance_app_teste', '203.0.113.4', {}), false);
});

test('accepts a private GitHub Actions PostgreSQL service only with explicit opt-in', () => {
  const environment = {
    GITHUB_ACTIONS: 'true',
    GITHUB_RUN_ID: '12345',
    FINANCE_APP_CI_POSTGRES_SERVICE: 'postgres',
    DATABASE_HOST: 'localhost',
  };

  assert.equal(isAuthorizedMigrationTarget('db_finance_app_teste', '172.18.0.2', environment), true);
  assert.equal(isAuthorizedMigrationTarget('db_finance_app', '172.18.0.2', environment), false);
  assert.equal(isAuthorizedMigrationTarget('db_finance_app_teste', '203.0.113.4', environment), false);
  assert.equal(isAuthorizedMigrationTarget('db_finance_app_teste', '172.18.0.2', { ...environment, GITHUB_RUN_ID: '' }), false);
  assert.equal(isAuthorizedMigrationTarget('db_finance_app_teste', '172.18.0.2', { ...environment, DATABASE_HOST: 'postgres' }), false);
});

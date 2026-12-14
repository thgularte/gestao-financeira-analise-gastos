const TEST_DATABASE = 'db_finance_app_teste';

function normalizedAddress(address) {
  return String(address ?? '')
    .split('/')[0]
    .replace(/^::ffff:/, '');
}

function isPrivateIpv4(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  return (
    parts[0] === 10 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168)
  );
}

function isAuthorizedMigrationTarget(database, address, environment = process.env) {
  if (database !== TEST_DATABASE) return false;

  const normalized = normalizedAddress(address);
  if (normalized === '127.0.0.1' || normalized === '::1') return true;

  return (
    environment.GITHUB_ACTIONS === 'true' &&
    Boolean(environment.GITHUB_RUN_ID) &&
    environment.FINANCE_APP_CI_POSTGRES_SERVICE === 'postgres' &&
    environment.DATABASE_HOST === 'localhost' &&
    isPrivateIpv4(normalized)
  );
}

module.exports = { isAuthorizedMigrationTarget };

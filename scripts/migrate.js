require('dotenv').config({ quiet: true });

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Client } = require('pg');
const { isAuthorizedMigrationTarget } = require('./migration-target.cjs');

const TEST_DATABASE = 'db_finance_app_teste';
const ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, 'database', 'migrations');
const BASELINE_PATH = path.join('database', 'baselines', 'migration-baseline.json');
const LEDGER_MIGRATION_VERSION = '0021';
const LEDGER_LOCK_KEY = 'finance-app:schema-migrations';

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// Only CRLF/LF may vary. Latin-1 preserves all other bytes, even invalid UTF-8.
function sqlBytes(value, eol = '\n') {
  return Buffer.from(value.toString('latin1').replace(/\r?\n/g, eol), 'latin1');
}

function normalizeSchemaDump(value) {
  const dump = sqlBytes(value, '\r\n').toString('latin1');
  return Buffer.from(dump.replace(/^\\(?:un)?restrict [A-Za-z0-9]+\r\n/gm, ''), 'latin1');
}

function readMigration(file, directory = MIGRATIONS_DIR) {
  const sql = sqlBytes(fs.readFileSync(path.join(directory, file)));
  return { file, sql, checksum: sha256(sql) };
}

function readBaseline(root = ROOT) {
  const baseline = JSON.parse(fs.readFileSync(path.join(root, BASELINE_PATH), 'utf8'));
  if (baseline.database !== TEST_DATABASE) {
    throw new Error(`Baseline must target ${TEST_DATABASE}.`);
  }
  const schemaPath = path.join(root, baseline.schemaFile);
  const schemaDump = fs.readFileSync(schemaPath);
  if (sha256(sqlBytes(schemaDump, '\r\n')) !== baseline.schemaSha256 || sha256(normalizeSchemaDump(schemaDump)) !== baseline.schemaFingerprint) {
    throw new Error('The versioned schema snapshot does not match its SHA-256 manifest.');
  }
  const directory = path.join(root, 'database', 'migrations');
  const historicalFiles = fs.readdirSync(directory)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file) && file.slice(0, 4) <= baseline.baselineVersion)
    .sort();
  if (historicalFiles.length !== baseline.migrationFiles.length) {
    throw new Error('The set of pre-baseline migration files changed; review the baseline before continuing.');
  }
  for (let index = 0; index < historicalFiles.length; index += 1) {
    const expected = baseline.migrationFiles[index];
    const file = historicalFiles[index];
    const version = file.slice(0, 4);
    // The original snapshot and 0001–0003 were recorded with Windows endings.
    const eol = version <= '0003' ? '\r\n' : '\n';
    const checksum = sha256(sqlBytes(fs.readFileSync(path.join(directory, file)), eol));
    if (file !== expected.name || version !== expected.version || checksum !== expected.sha256) {
      throw new Error(`Historical migration source differs from the baseline manifest: ${expected.name}`);
    }
  }
  return baseline;
}

function connectionOptions() {
  return {
    host: process.env.DATABASE_HOST,
    port: Number(process.env.DATABASE_PORT || 5432),
    database: process.env.DATABASE_NAME,
    user: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD || '',
    ssl: process.env.DATABASE_SSL === 'true',
    application_name: 'finance-api-migrations',
  };
}

function dumpProgram() {
  if (process.env.PG_DUMP_PATH) return process.env.PG_DUMP_PATH;
  if (process.platform === 'win32') {
    return path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PostgreSQL', '18', 'bin', 'pg_dump.exe');
  }
  return 'pg_dump';
}

function dumpCurrentSchema(baseline) {
  const connection = connectionOptions();
  const dumpVersion = execFileSync(dumpProgram(), ['--version'], { encoding: 'utf8' }).trim();
  if (!dumpVersion.endsWith(baseline.serverVersion)) {
    throw new Error(`The schema snapshot requires pg_dump ${baseline.serverVersion}; found ${dumpVersion}.`);
  }
  const output = execFileSync(dumpProgram(), [
    '--schema-only', '--no-owner', '--no-privileges', '--no-comments', '--schema=public',
    '--host', connection.host,
    '--port', String(connection.port),
    '--username', connection.user,
    '--dbname', connection.database,
  ], {
    env: { ...process.env, PGPASSWORD: connection.password },
    maxBuffer: 30 * 1024 * 1024,
  });
  if (sha256(normalizeSchemaDump(output)) !== baseline.schemaFingerprint) {
    throw new Error('The effective database schema differs from the versioned baseline snapshot. No migration was applied.');
  }
}

async function begin(client) {
  await client.query('BEGIN');
}

async function commit(client) {
  await client.query('COMMIT');
}

async function rollback(client) {
  await client.query('ROLLBACK').catch(() => undefined);
}

async function bootstrapBaseline(client, baseline, rows) {
  if (rows.ledgerExists) throw new Error('The migration ledger already exists; baseline bootstrap is not repeatable.');
  dumpCurrentSchema(baseline);
  const ledgerMigration = readMigration(`${LEDGER_MIGRATION_VERSION}_create_schema_migrations.sql`);
  await begin(client);
  try {
    await client.query(ledgerMigration.sql.toString('utf8'));
    await client.query(
      `INSERT INTO public.schema_migrations(version, name, checksum, baseline_version)
       VALUES ('BASELINE', $1, $2, $3), ($4, $5, $6, NULL)`,
      [
        `schema-snapshot-through-${baseline.baselineVersion}`,
        baseline.schemaSha256,
        baseline.baselineVersion,
        LEDGER_MIGRATION_VERSION,
        ledgerMigration.file,
        ledgerMigration.checksum,
      ],
    );
    await commit(client);
  } catch (error) {
    await rollback(client);
    throw error;
  }
  process.stdout.write(`Baseline registrado como estado agregado até ${baseline.baselineVersion}; migration ${LEDGER_MIGRATION_VERSION} registrada.\n`);
}

async function readLedger(client) {
  const check = await client.query("SELECT to_regclass('public.schema_migrations') AS table_name");
  if (!check.rows[0].table_name) return { ledgerExists: false, rows: [] };
  const result = await client.query(
    'SELECT version, name, checksum, baseline_version FROM public.schema_migrations ORDER BY version',
  );
  return { ledgerExists: true, rows: result.rows };
}

function validatedPending(ledger, baseline, directory = MIGRATIONS_DIR) {
  const markers = ledger.rows.filter((row) => row.version === 'BASELINE');
  if (markers.length !== 1 || markers[0].baseline_version !== baseline.baselineVersion || markers[0].checksum.trim() !== baseline.schemaSha256) {
    throw new Error('The database baseline marker does not match the versioned baseline manifest.');
  }
  const files = fs.readdirSync(directory)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file) && file.slice(0, 4) > baseline.baselineVersion)
    .sort();
  const migrations = files.map((file) => readMigration(file, directory));
  const byVersion = new Map(migrations.map((migration) => [migration.file.slice(0, 4), migration]));
  if (byVersion.size !== files.length) throw new Error('Duplicate migration version.');
  const recorded = new Set(ledger.rows.map((row) => row.version));
  if (!recorded.has(LEDGER_MIGRATION_VERSION)) throw new Error('Missing ledger bootstrap migration.');
  for (const row of ledger.rows) {
    if (row.version === 'BASELINE') continue;
    const migration = byVersion.get(row.version);
    if (!migration || migration.file !== row.name) throw new Error('Ledger migration missing or renamed: ' + row.version);
    const checksum = row.checksum.trim();
    const legacyLedger = row.version === LEDGER_MIGRATION_VERSION && checksum === sha256(sqlBytes(migration.sql, '\r\n'));
    if (checksum !== migration.checksum && !legacyLedger) {
      throw new Error('Applied migration differs from the ledger checksum: ' + row.name);
    }
  }
  return migrations.filter(({ file }) => !recorded.has(file.slice(0, 4)));
}

async function applyPending(client, baseline, ledger) {
  const pending = validatedPending(ledger, baseline);
  for (const migration of pending) {
    const { file } = migration;
    await begin(client);
    try {
      await client.query(migration.sql.toString('utf8'));
      await client.query(
        'INSERT INTO public.schema_migrations(version, name, checksum) VALUES ($1, $2, $3)',
        [file.slice(0, 4), file, migration.checksum],
      );
      await commit(client);
      process.stdout.write(`Aplicada ${file}.\n`);
    } catch (error) {
      await rollback(client);
      throw error;
    }
  }
  if (!pending.length) {
    process.stdout.write('Nenhuma migration pendente.\n');
  }
}

async function status(client, baseline, ledger) {
  if (!ledger.ledgerExists) {
    process.stdout.write(JSON.stringify({ database: TEST_DATABASE, ledger: 'missing', baselineVersion: baseline.baselineVersion, bootstrapRequired: true }) + '\n');
    return;
  }
  const pending = validatedPending(ledger, baseline).map(({ file }) => file);
  process.stdout.write(JSON.stringify({ database: TEST_DATABASE, baselineVersion: baseline.baselineVersion, appliedAfterBaseline: ledger.rows.filter((row) => row.version !== 'BASELINE').map((row) => row.version), pending }) + '\n');
}

async function main() {
  const command = process.argv[2] || 'up';
  if (!['up', '--baseline', '--status'].includes(command)) {
    throw new Error('Usage: node scripts/migrate.js [--status|--baseline]');
  }
  const baseline = readBaseline();
  const client = new Client(connectionOptions());
  await client.connect();
  try {
    const target = await client.query(
      `SELECT current_database() AS database, inet_server_addr()::text AS address,
              inet_server_port() AS port, current_setting('server_version') AS server_version`,
    );
    const current = target.rows[0];
    const address = current.address?.split('/')[0].replace(/^::ffff:/, '');
    if (!isAuthorizedMigrationTarget(current.database, address)) {
      throw new Error(`Refusing migration command outside local ${TEST_DATABASE} or the explicitly opted-in private GitHub Actions PostgreSQL service; effective target was ${current.database} at ${address}:${current.port}.`);
    }
    if (current.server_version !== baseline.serverVersion) {
      throw new Error(`PostgreSQL version differs from the schema baseline: ${current.server_version}.`);
    }
    await client.query('SELECT pg_advisory_lock(hashtextextended($1::text, 734291))', [LEDGER_LOCK_KEY]);
    try {
      const ledger = await readLedger(client);
      if (command === '--status') return await status(client, baseline, ledger);
      if (command === '--baseline') return await bootstrapBaseline(client, baseline, ledger);
      if (!ledger.ledgerExists) throw new Error('Migration ledger is missing; verify the schema snapshot and run `npm run migrations:baseline` once.');
      await applyPending(client, baseline, ledger);
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtextextended($1::text, 734291))', [LEDGER_LOCK_KEY]);
    }
  } finally {
    await client.end();
  }
}

module.exports = { readBaseline, normalizeSchemaDump, validatedPending };

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}

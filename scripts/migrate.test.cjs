const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { readBaseline, normalizeSchemaDump, validatedPending } = require('./migrate.js');

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const original = readBaseline();
const bootstrap = '0021_create_schema_migrations.sql';

function fixture(t, eol) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'finance-baseline-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'database/migrations');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'database/baselines'));
  fs.writeFileSync(path.join(root, 'database/baselines/migration-baseline.json'), JSON.stringify(original));
  const snapshot = path.join(root, original.schemaFile);
  const scripts = [...original.migrationFiles.map((entry) => entry.name), bootstrap];
  for (const target of [snapshot, ...scripts.map((name) => path.join(dir, name))]) {
    const source = path.join(__dirname, '..', path.relative(root, target));
    fs.writeFileSync(target, fs.readFileSync(source, 'utf8').replace(/\r?\n/g, eol));
  }
  return { root, snapshot, dir };
}

for (const eol of ['\n', '\r\n']) {
  test('preserves the manifest and dump fingerprint with ' + JSON.stringify(eol), (t) => {
    const { root, snapshot } = fixture(t, eol);
    assert.deepEqual(readBaseline(root), original);
    const dump = fs.readFileSync(snapshot, 'utf8');
    const effective = dump.replace(/(\\(?:un)?restrict) \w+/g, '$1 DifferentKey');
    assert.equal(hash(normalizeSchemaDump(Buffer.from(effective))), original.schemaFingerprint);
    assert.notEqual(hash(normalizeSchemaDump(Buffer.from(effective + 'SELECT 1;\n'))), original.schemaFingerprint);
    fs.appendFileSync(snapshot, eol);
    assert.throws(() => readBaseline(root), /snapshot/);
  });
}

test('rejects missing, renamed or modified history on either side of the EOL boundary', (t) => {
  const { root, dir } = fixture(t, '\n');
  for (const { name } of original.migrationFiles.slice(2, 4)) {
    const file = path.join(dir, name);
    const bytes = fs.readFileSync(file);
    fs.appendFileSync(file, 'SELECT 1;\n');
    assert.throws(() => readBaseline(root), /Historical migration/);
    fs.writeFileSync(file, bytes);
    const renamed = path.join(dir, name.slice(0, 4) + '_renamed.sql');
    fs.renameSync(file, renamed);
    assert.throws(() => readBaseline(root), /Historical migration/);
    fs.unlinkSync(renamed);
    assert.throws(() => readBaseline(root), /set of pre-baseline/);
    fs.writeFileSync(file, bytes);
  }
});

test('validates the original marker, both 0021 endings and all applied checksums before status or up', (t) => {
  const { dir } = fixture(t, '\n');
  const sql = fs.readFileSync(path.join(dir, bootstrap), 'utf8');
  const marker = { version: 'BASELINE', baseline_version: '0020', checksum: original.schemaSha256 };
  const row = { version: '0021', name: bootstrap, checksum: hash(sql) };
  const ledger = { rows: [marker, row] };
  const pending = () => validatedPending(ledger, original, dir);
  assert.deepEqual(pending(), []);
  row.checksum = hash(sql.replace(/\n/g, '\r\n'));
  assert.deepEqual(pending(), []);
  const next = '0022_fixture.sql';
  fs.writeFileSync(path.join(dir, next), 'SELECT 1;\r\n');
  assert.deepEqual(pending().map((item) => item.file), [next]);
  ledger.rows.push({ version: '0022', name: next, checksum: hash('SELECT 1;\n') });
  assert.deepEqual(pending(), []);
  fs.writeFileSync(path.join(dir, next), 'SELECT 2;\n');
  assert.throws(pending, /checksum/);
  ledger.rows.pop();
  row.checksum = hash('unknown');
  assert.throws(pending, /checksum/);
  marker.checksum = hash('unknown');
  assert.throws(pending, /baseline marker/);
});

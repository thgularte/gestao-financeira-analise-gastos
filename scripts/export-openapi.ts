import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { VersioningType } from '@nestjs/common';

const requireFromScript = createRequire(__filename);
let stage = 'loading modules';

async function exportOpenApi() {
  // Schema generation only initializes the Nest application and never queries the database.
  process.env.DATABASE_HOST = '127.0.0.1';
  process.env.DATABASE_PORT = '5432';
  process.env.DATABASE_NAME = 'db_finance_app_teste';
  process.env.DATABASE_USER ??= 'postgres';
  process.env.DATABASE_PASSWORD ??= '';
  process.env.JWT_SECRET ??= 'local-openapi-schema-generation-secret-only';

  const { AppModule } = requireFromScript(
    '../src/app.module',
  ) as typeof import('../src/app.module');
  const { setupOpenApi } = requireFromScript(
    '../src/openapi',
  ) as typeof import('../src/openapi');
  const outputPath = resolve(process.argv[2] ?? 'docs/openapi.json');
  stage = 'initializing NestJS';
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    stage = 'generating schema';
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    const document = setupOpenApi(app);
    stage = 'writing schema';
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    stage = 'closing application';
  } finally {
    await app.close();
  }
}

void exportOpenApi().catch((error: unknown) => {
  const detail = error instanceof Error ? error.message.split(/\r?\n/)[0] : 'Unknown error';
  const sensitive = Object.entries(process.env)
    .filter(([key, value]) => value && /password|secret|token|authorization|private_key|database_url/i.test(key))
    .map(([, value]) => value!);
  const safe = sensitive.reduce((text, value) => text.replaceAll(value, '[redacted]'), detail);
  process.stderr.write(`OpenAPI export failed while ${stage}: ${safe}\n`);
  process.exitCode = 1;
});

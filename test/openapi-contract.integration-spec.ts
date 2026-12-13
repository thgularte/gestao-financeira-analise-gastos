/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupOpenApi } from '../src/openapi';

describe('OpenAPI contract', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    setupOpenApi(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('publishes the package version, auth scheme and API route groups', async () => {
    const contract = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    const packageJson = JSON.parse(
      readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
    ) as { version: string };

    expect(contract.body.info.version).toBe(packageJson.version);
    expect(
      Object.values(contract.body.components.securitySchemes),
    ).toContainEqual(
      expect.objectContaining({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      }),
    );

    const paths = Object.keys(contract.body.paths);
    for (const path of [
      '/api/v1/auth/sign-up',
      '/api/v1/auth/sign-in',
      '/api/v1/auth/refresh',
      '/api/v1/auth/sign-out',
      '/api/v1/auth/me',
      '/api/v1/me/profile',
      '/api/v1/accounts',
      '/api/v1/categories',
      '/api/v1/income-sources',
      '/api/v1/transactions',
      '/api/v1/cards',
      '/api/v1/card-statements',
      '/api/v1/budgets',
      '/api/v1/budget-periods',
      '/api/v1/financial-months/bootstrap',
      '/api/v1/fixed-bills',
      '/api/v1/fixed-bill-occurrences',
      '/api/v1/recurring-incomes',
      '/api/v1/recurring-income-occurrences',
      '/api/v1/reserves',
      '/api/v1/reserves/{id}/movements',
      '/api/v1/investments',
      '/api/v1/loans',
      '/api/v1/debts',
      '/api/v1/dashboard/summary',
      '/api/v1/financial-change-log',
      '/api/v1/idempotency/{key}',
      '/api/v1/health',
      '/api/v1/health/ready',
    ]) {
      expect(paths).toContain(path);
    }
  });

  it('documents an optional idempotency key on every non-auth write operation', async () => {
    const contract = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    for (const [path, pathItem] of Object.entries(contract.body.paths)) {
      if (path.startsWith('/api/v1/auth/')) continue;
      for (const method of ['post', 'put', 'patch', 'delete']) {
        const operation = pathItem[method];
        if (!operation) continue;
        expect(operation.parameters).toContainEqual(
          expect.objectContaining({
            name: 'Idempotency-Key',
            in: 'header',
            required: false,
            schema: { type: 'string', format: 'uuid' },
          }),
        );
      }
    }
  });
});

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

    expect(contract.body.openapi).toBe('3.1.0');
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
      '/api/v1/accounts/page',
      '/api/v1/accounts/balance-transactions/page',
      '/api/v1/categories',
      '/api/v1/categories/page',
      '/api/v1/income-sources',
      '/api/v1/income-sources/page',
      '/api/v1/transactions',
      '/api/v1/transactions/all/page',
      '/api/v1/cards',
      '/api/v1/cards/page',
      '/api/v1/cards/purchases/cancelled/page',
      '/api/v1/card-statements',
      '/api/v1/budgets',
      '/api/v1/budgets/page',
      '/api/v1/budget-periods',
      '/api/v1/financial-months/bootstrap',
      '/api/v1/fixed-bills',
      '/api/v1/fixed-bills/page',
      '/api/v1/fixed-bill-occurrences',
      '/api/v1/fixed-bill-occurrences/page',
      '/api/v1/recurring-incomes',
      '/api/v1/recurring-incomes/page',
      '/api/v1/recurring-income-occurrences',
      '/api/v1/recurring-income-occurrences/page',
      '/api/v1/investments/movements/active/page',
      '/api/v1/card-statements/page',
      '/api/v1/reserves',
      '/api/v1/reserves/page',
      '/api/v1/reserves/{id}/movements',
      '/api/v1/reserves/{id}/movements/page',
      '/api/v1/investments',
      '/api/v1/investments/page',
      '/api/v1/investments/valuations/active/page',
      '/api/v1/investments/{id}/valuations/page',
      '/api/v1/loans',
      '/api/v1/loans/page',
      '/api/v1/debts',
      '/api/v1/debts/page',
      '/api/v1/dashboard/summary',
      '/api/v1/financial-change-log',
      '/api/v1/idempotency/{key}',
      '/api/v1/health',
      '/api/v1/health/ready',
    ]) {
      expect(paths).toContain(path);
    }
    const operationCount = Object.values(
      contract.body.paths as Record<string, Record<string, unknown>>,
    ).reduce<number>(
      (total, pathItem) =>
        total +
        ['get', 'post', 'put', 'patch', 'delete'].filter(
          (method) => pathItem[method],
        ).length,
      0,
    );
    expect(operationCount).toBe(137);
  });

  it('documents the additive account pagination route and bounded query parameters', async () => {
    const contract = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    const operation = contract.body.paths['/api/v1/accounts/page'].get;

    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'page',
          in: 'query',
          schema: expect.objectContaining({ type: 'integer', minimum: 0 }),
        }),
        expect.objectContaining({
          name: 'pageSize',
          in: 'query',
          schema: expect.objectContaining({
            type: 'integer',
            minimum: 1,
            maximum: 100,
          }),
        }),
      ]),
    );
    expect(
      operation.responses['200'].content['application/json'].schema,
    ).toEqual({
      $ref: '#/components/schemas/AccountPageDto',
    });
    expect(contract.body.components.schemas.AccountPageDto.properties).toEqual(
      expect.objectContaining({
        page: expect.objectContaining({ type: 'integer', minimum: 0 }),
        pageSize: expect.objectContaining({
          type: 'integer',
          minimum: 1,
          maximum: 100,
        }),
        total: expect.objectContaining({ type: 'integer', minimum: 0 }),
        entries: expect.objectContaining({
          type: 'array',
          items: { $ref: '#/components/schemas/AccountResponseDto' },
        }),
      }),
    );
  });

  it('documents the additive category pagination route and response envelope', async () => {
    const contract = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    const operation = contract.body.paths['/api/v1/categories/page'].get;

    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'page',
          in: 'query',
          schema: expect.objectContaining({ type: 'integer', minimum: 0 }),
        }),
        expect.objectContaining({
          name: 'pageSize',
          in: 'query',
          schema: expect.objectContaining({
            type: 'integer',
            minimum: 1,
            maximum: 100,
          }),
        }),
        expect.objectContaining({ name: 'active', in: 'query' }),
      ]),
    );
    expect(
      operation.responses['200'].content['application/json'].schema,
    ).toEqual({ $ref: '#/components/schemas/CategoryPageDto' });
    expect(
      contract.body.components.schemas.CategoryPageDto.properties.entries,
    ).toEqual({
      type: 'array',
      items: { $ref: '#/components/schemas/CategoryResponseDto' },
    });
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

  it('references the standard error envelope for every documented client/server error', async () => {
    const contract = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    for (const pathItem of Object.values(contract.body.paths)) {
      for (const [method, operation] of Object.entries(pathItem)) {
        if (!['get', 'post', 'put', 'patch', 'delete'].includes(method))
          continue;
        for (const [status, response] of Object.entries(operation.responses)) {
          if (!status.startsWith('4') && !status.startsWith('5')) continue;
          expect(response.content?.['application/json']?.schema).toEqual({
            $ref: '#/components/schemas/ApiErrorEnvelopeDto',
          });
        }
      }
    }
  });

  it('documents account request and response fields with precise types and examples', async () => {
    const contract = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    const schemas = contract.body.components.schemas;

    expect(schemas.CreateAccountDto.properties).toEqual(
      expect.objectContaining({
        accountType: expect.objectContaining({
          enum: ['CHECKING', 'DIGITAL', 'CASH', 'INVESTMENT'],
          example: 'CHECKING',
        }),
        institutionName: expect.objectContaining({
          type: ['string', 'null'],
          example: 'Banco Exemplo',
        }),
        initialBalanceCents: expect.objectContaining({
          type: 'integer',
          format: 'int64',
          minimum: 0,
          example: 125000,
        }),
        initialBalanceDate: expect.objectContaining({
          type: 'string',
          format: 'date',
          example: '2026-11-01',
        }),
      }),
    );
    expect(schemas.AccountResponseDto.properties.institutionName).toEqual(
      expect.objectContaining({ type: ['string', 'null'] }),
    );
    expect(schemas.UpdateAccountDto.required ?? []).toEqual([]);
    expect(schemas.AccountResponseDto.properties.archivedAt).toEqual(
      expect.objectContaining({
        type: ['string', 'null'],
        format: 'date-time',
        example: null,
      }),
    );
    expect(
      schemas.BalanceTransactionResponseDto.properties.sourceAccountId,
    ).toEqual(
      expect.objectContaining({
        type: ['string', 'null'],
        format: 'uuid',
      }),
    );
    expect(schemas.CreateCategoryDto.properties).toEqual(
      expect.objectContaining({
        name: expect.objectContaining({
          type: 'string',
          example: 'Alimentação',
        }),
        description: expect.objectContaining({
          type: ['string', 'null'],
          example: 'Mercado e refeições',
        }),
      }),
    );
    expect(schemas.UpdateCategoryDto.required ?? []).toEqual([]);
    expect(schemas.CreateIncomeSourceDto.properties.name).toEqual(
      expect.objectContaining({ type: 'string', example: 'Salário' }),
    );
    expect(schemas.UpdateIncomeSourceDto.required ?? []).toEqual([]);
    expect(schemas.InProgressCreditPurchaseDto.properties).toEqual(
      expect.objectContaining({
        purchaseDate: expect.objectContaining({
          type: 'string',
          format: 'date',
        }),
        totalAmountCents: expect.objectContaining({
          type: 'integer',
          format: 'int64',
        }),
        installmentCount: expect.objectContaining({ type: 'integer' }),
        paidInstallmentCount: expect.objectContaining({ type: 'integer' }),
      }),
    );
    expect(schemas.InvestmentMovementResponseDto.properties).toEqual(
      expect.objectContaining({
        sourceAccountId: expect.objectContaining({
          type: ['string', 'null'],
          format: 'uuid',
        }),
        destinationAccountId: expect.objectContaining({
          type: ['string', 'null'],
          format: 'uuid',
        }),
        categoryId: expect.objectContaining({
          type: ['string', 'null'],
          format: 'uuid',
        }),
        notes: expect.objectContaining({ type: ['string', 'null'] }),
      }),
    );
    expect(
      schemas.ReserveSummaryResponseDto.properties.movements.items,
    ).toEqual(
      expect.objectContaining({
        $ref: '#/components/schemas/MovementResponseDto',
      }),
    );
    expect(schemas.SignUpDto.properties.email).toEqual(
      expect.objectContaining({
        type: 'string',
        format: 'email',
        example: 'pessoa@example.test',
      }),
    );
    expect(schemas.SignUpDto.properties.password).toEqual(
      expect.objectContaining({ writeOnly: true, minLength: 8, maxLength: 72 }),
    );
    expect(schemas.RefreshDto.properties.refreshToken).toEqual(
      expect.objectContaining({
        writeOnly: true,
        minLength: 40,
        maxLength: 100,
      }),
    );
    expect(schemas.CreateProfileDto.properties.name).toEqual(
      expect.objectContaining({ type: 'string', example: 'Pessoa Exemplo' }),
    );
    expect(schemas.ProfileResponseDto.properties.createdAt).toEqual(
      expect.objectContaining({ type: 'string', format: 'date-time' }),
    );
    expect(schemas.CreateExpenseDto.properties.amountCents).toEqual(
      expect.objectContaining({
        type: 'integer',
        format: 'int64',
        minimum: 1,
        example: 12345,
      }),
    );
    expect(
      schemas.TransactionResponseDto.properties.transactionType.enum,
    ).toContain('TRANSFER');
    expect(schemas.TransactionResponseDto.properties.paymentMethod).toEqual(
      expect.objectContaining({
        type: ['string', 'null'],
        enum: ['PIX', 'DEBIT', 'BOLETO', 'CASH', 'CREDIT_CARD', 'OTHER'],
      }),
    );
    expect(
      schemas.RecurringOccurrenceResponseDto.properties.incomeSource.type,
    ).toEqual(['object', 'null']);
    expect(
      schemas.RecurringOccurrenceResponseDto.properties.incomeSource.allOf,
    ).toContainEqual({ $ref: '#/components/schemas/IncomeSourceSummaryDto' });
    expect(schemas.RecurringOccurrenceResponseDto.properties.createdAt).toEqual(
      expect.objectContaining({ type: 'string', format: 'date-time' }),
    );
    expect(schemas.CardResponseDto.properties.institutionName).toEqual(
      expect.objectContaining({
        type: ['string', 'null'],
        example: 'Banco Exemplo',
      }),
    );
    expect(schemas.CardResponseDto.properties.creditLimitCents).toEqual(
      expect.objectContaining({ type: ['integer', 'null'], format: 'int64' }),
    );
    expect(schemas.CreateBudgetDto.properties.monthlyAmountCents).toEqual(
      expect.objectContaining({ type: 'integer', format: 'int64', minimum: 1 }),
    );
    expect(schemas.BudgetResponseDto.properties.endsOn).toEqual(
      expect.objectContaining({ type: ['string', 'null'], format: 'date' }),
    );
    expect(schemas.FixedBillResponseDto.properties.expectedDay).toEqual(
      expect.objectContaining({
        type: ['integer', 'null'],
        minimum: 1,
        maximum: 31,
      }),
    );
    expect(schemas.FixedBillUpdateDto.properties.estimatedAmountCents).toEqual(
      expect.objectContaining({
        type: 'integer',
        format: 'int64',
        minimum: 1,
      }),
    );
    expect(schemas.OccurrenceResponseDto.properties.status.enum).toEqual([
      'PENDING',
      'PAID',
      'CANCELLED',
    ]);
    expect(schemas.BudgetPeriodChoiceResponseDto.properties.categoryId).toEqual(
      expect.objectContaining({ type: ['string', 'null'], format: 'uuid' }),
    );
    for (const [name, schema] of Object.entries(schemas)) {
      expect(schema).toHaveProperty('example');
      expect(schema.example).toBeDefined();
      expect(name).toBeTruthy();
      for (const [propertyName, property] of Object.entries(
        schema.properties ?? {},
      )) {
        if (!/Cents$/.test(propertyName)) continue;
        const propertyType = property.type as unknown;
        if (
          propertyType !== 'integer' &&
          !(Array.isArray(propertyType) && propertyType.includes('integer'))
        )
          continue;
        expect(property).toEqual(
          expect.objectContaining({
            format: 'int64',
            minimum: expect.any(Number),
            description: expect.stringContaining('centavos'),
          }),
        );
      }
    }
  });
});

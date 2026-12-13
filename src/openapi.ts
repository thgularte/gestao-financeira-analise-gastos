import { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';

export function setupOpenApi(app: INestApplication): OpenAPIObject {
  const documentOptions = new DocumentBuilder()
    .setTitle('Finance App API')
    .setDescription(
      'Finance API. Idempotency-Key is optional during the gradual client rollout and is accepted on authenticated write operations.',
    )
    .setVersion(process.env.npm_package_version ?? '0.0.1')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, documentOptions);
  const paths = document.paths as unknown as Record<
    string,
    Record<string, { parameters?: Array<Record<string, unknown>> } | undefined>
  >;
  for (const [path, pathItem] of Object.entries(paths)) {
    if (path.startsWith('/api/v1/auth/')) continue;
    for (const method of ['post', 'put', 'patch', 'delete']) {
      const operation = pathItem[method];
      if (!operation) continue;
      operation.parameters ??= [];
      if (
        operation.parameters.some(
          (parameter) => parameter.name === 'Idempotency-Key',
        )
      )
        continue;
      operation.parameters.push({
        name: 'Idempotency-Key',
        in: 'header',
        required: false,
        description:
          'UUID v4 for this financial intention. Reuse the same value for retries and refresh recovery.',
        schema: { type: 'string', format: 'uuid' },
      });
    }
  }
  SwaggerModule.setup('api/docs', app, document);
  return document;
}

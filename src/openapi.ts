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
  attachComponentExamples(document);
  normalizeOpenApi31(document);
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

type SchemaNode = Record<string, unknown>;

// Generate structural documentation placeholders only; never read runtime or database values.
function attachComponentExamples(document: OpenAPIObject): void {
  const schemas = (document.components?.schemas ?? {}) as Record<
    string,
    SchemaNode
  >;
  for (const schema of Object.values(schemas)) {
    const properties = (schema.properties ?? {}) as Record<string, SchemaNode>;
    for (const [name, property] of Object.entries(properties)) {
      const type = property.type;
      const isInteger =
        type === 'integer' || (Array.isArray(type) && type.includes('integer'));
      if (!/Cents$/.test(name) || !isInteger) continue;
      property.description ??= 'Valor monetário em centavos.';
      property.minimum ??= 0;
    }
    if (schema.example === undefined && schema.examples === undefined) {
      schema.example = deriveExample(schema, schemas);
    }
  }
}

function normalizeOpenApi31(document: OpenAPIObject): void {
  document.openapi = '3.1.0';
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object') return;

    const schema = value as Record<string, unknown>;
    if (schema.nullable === true) {
      delete schema.nullable;
      if (typeof schema.type === 'string') schema.type = [schema.type, 'null'];
      else if (Array.isArray(schema.type) && !schema.type.includes('null'))
        schema.type.push('null');
      else if (typeof schema.$ref === 'string') {
        const reference = schema.$ref;
        delete schema.$ref;
        schema.anyOf = [{ $ref: reference }, { type: 'null' }];
      } else if (schema.properties) schema.type = ['object', 'null'];
      else if (Array.isArray(schema.enum) && schema.enum.length > 0) {
        const firstValue: unknown = (schema.enum as unknown[])[0];
        schema.type = [typeof firstValue, 'null'];
      }
    }
    Object.values(schema).forEach(visit);
  };
  visit(document);
}

function deriveExample(
  schema: SchemaNode,
  schemas: Record<string, SchemaNode>,
  depth = 0,
): unknown {
  if (schema.example !== undefined) return schema.example;
  if (depth > 8) return {};
  if (Array.isArray(schema.enum) && schema.enum.length > 0)
    return schema.enum[0];

  const reference = schema.$ref;
  if (typeof reference === 'string') {
    const name = reference.split('/').at(-1);
    const referenced = name ? schemas[name] : undefined;
    return referenced ? deriveExample(referenced, schemas, depth + 1) : {};
  }

  const allOf = schema.allOf;
  if (Array.isArray(allOf)) {
    return allOf.reduce<Record<string, unknown>>((result, member) => {
      if (!member || typeof member !== 'object') return result;
      const example = deriveExample(member as SchemaNode, schemas, depth + 1);
      if (example && typeof example === 'object' && !Array.isArray(example))
        Object.assign(result, example);
      return result;
    }, {});
  }

  if (schema.type === 'object' || schema.properties) {
    const properties = (schema.properties ?? {}) as Record<string, SchemaNode>;
    const required = Array.isArray(schema.required)
      ? new Set(
          schema.required.filter(
            (field): field is string => typeof field === 'string',
          ),
        )
      : new Set(Object.keys(properties));
    return Object.fromEntries(
      [...required]
        .filter((name) => properties[name])
        .map((name) => [
          name,
          deriveExample(properties[name], schemas, depth + 1),
        ]),
    );
  }

  if (schema.type === 'array') return [];
  if (schema.type === 'boolean') return true;
  if (schema.type === 'integer' || schema.type === 'number')
    return typeof schema.minimum === 'number' ? schema.minimum : 0;
  if (schema.type === 'string') {
    if (schema.format === 'uuid') return '11111111-1111-4111-8111-111111111111';
    if (schema.format === 'email') return 'pessoa@example.test';
    if (schema.format === 'date') return '2026-11-01';
    if (schema.format === 'date-time') return '2026-11-01T12:00:00.000Z';
    if (schema.writeOnly === true)
      return 'example-placeholder-not-a-credential';
    return 'exemplo';
  }
  return {};
}

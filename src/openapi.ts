import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupOpenApi(app: INestApplication) {
  const documentOptions = new DocumentBuilder()
    .setTitle('Finance App API')
    .setDescription(
      'API paralela da Fase 1 para o PostgreSQL local de desenvolvimento.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    'api/docs',
    app,
    SwaggerModule.createDocument(app, documentOptions),
  );
}

import { NestFactory } from '@nestjs/core';
import { VersioningType } from '@nestjs/common';
import { AppModule } from './app.module';
import { setupOpenApi } from './openapi';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configuredCorsOrigins = (
    process.env.CORS_ORIGINS ?? process.env.CORS_ORIGIN
  )
    ?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const corsOrigins = configuredCorsOrigins?.length
    ? configuredCorsOrigins
    : process.env.NODE_ENV === 'production'
      ? []
      : ['http://localhost:8081', 'http://localhost:19006'];
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });
  app.enableShutdownHooks();
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  setupOpenApi(app);
  await app.listen(Number(process.env.PORT ?? 3000));
}

void bootstrap();

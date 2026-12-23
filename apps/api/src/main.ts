import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AppConfigService } from './config/app-config.service.js';

async function bootstrap(): Promise<void> {
  // rawBody: the WhatsApp webhook checks Meta's signature over the exact bytes received.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
  configureApp(app);

  const config = app.get(AppConfigService);
  const host = config.get('API_HOST');
  const port = config.get('API_PORT');
  const server = await app.listen(port, host);
  // Caddy reuses upstream connections. Node closes idle ones after 5 s by default, and a request
  // sent on a connection closed at that instant fails with a 502. Stay above Caddy's idle time.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const logger = app.get(Logger);
  logger.log(`API listening on http://${host}:${port}/api/v1`, 'Bootstrap');
  if (config.get('SWAGGER_ENABLED')) {
    logger.log(`Swagger UI on http://${host}:${port}/api/docs`, 'Bootstrap');
  }
}

await bootstrap();

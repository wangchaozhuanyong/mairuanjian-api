import { NestFactory } from '@nestjs/core';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { ApiResponseInterceptor } from './common/interceptors/api-response.interceptor';
import { CloudflareV2AppModule } from './cloudflare-v2-app.module';

export async function createCloudflareV2HttpServer() {
  const app = await NestFactory.create(CloudflareV2AppModule, {
    logger: ['error', 'warn']
  });
  const allowedOrigins = process.env.CORS_ORIGIN?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new ApiResponseInterceptor());
  app.enableCors({
    origin: allowedOrigins?.length ? allowedOrigins : true,
    credentials: true
  });

  await app.init();
  return app.getHttpServer();
}

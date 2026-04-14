import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
// import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { ZodValidationPipe } from 'nestjs-zod';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    forceCloseConnections: true,
  });

  // Set global API prefix - all routes will be prefixed with /api
  app.setGlobalPrefix('api');

  // Register global Zod validation pipe
  app.useGlobalPipes(new ZodValidationPipe());

  // Register global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Register global response interceptor
  // app.useGlobalInterceptors(new TransformInterceptor());

  app.enableShutdownHooks();

  await app.listen(process.env.PORT ?? 3001);
}
bootstrap();

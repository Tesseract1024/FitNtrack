import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';
import { Logger, LoggerErrorInterceptor } from 'nestjs-pino';
import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);
  app.useGlobalInterceptors(new LoggerErrorInterceptor());

  const config = app.get(AppConfigService);

  // Behind Supabase/Render/Fly/Nginx etc. so req.ip reflects the real client
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(compression());

  app.enableCors({
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
    maxAge: 600,
  });

  // Health probes live outside the versioned prefix so infra config never changes
  app.setGlobalPrefix(config.apiPrefix, { exclude: ['health', 'health/live', 'health/ready'] });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: false,
    }),
  );

  app.enableShutdownHooks();

  if (!config.isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Fit N Track API')
      .setDescription(
        'Backend for the Fit N Track coaching platform (admin portal, client web app and Flutter app).',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addTag('Auth')
      .addTag('Admin - Clients')
      .addTag('Admin - Exercises')
      .addTag('Admin - Programs')
      .addTag('Admin - Check-in templates')
      .addTag('Admin - Tracking')
      .addTag('Admin - Dashboard')
      .addTag('Me')
      .addTag('Me - Training')
      .addTag('Me - Tracking')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document, {
      customSiteTitle: 'Fit N Track API',
      swaggerOptions: { persistAuthorization: true, tagsSorter: 'alpha', operationsSorter: 'alpha' },
    });
  }

  await app.listen(config.port);
  logger.log(`API ready on http://localhost:${config.port}/${config.apiPrefix}`);
  if (!config.isProduction) logger.log(`Swagger UI on http://localhost:${config.port}/docs`);
}

void bootstrap();

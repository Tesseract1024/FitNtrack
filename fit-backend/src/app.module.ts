import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { ScreeningClearedGuard } from './common/guards/screening-cleared.guard';
import { TransformResponseInterceptor } from './common/interceptors/transform-response.interceptor';
import { AppConfigModule } from './config/app-config.module';
import { AppConfigService } from './config/app-config.service';
import { AuditModule } from './infrastructure/audit/audit.module';
import { NotificationsModule } from './infrastructure/notifications/notifications.module';
import { MailModule } from './infrastructure/mail/mail.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { AuthModule } from './modules/auth/auth.module';
import { CheckinsModule } from './modules/checkins/checkins.module';
import { ClientsModule } from './modules/clients/clients.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { MessagesModule } from './modules/messages/messages.module';
import { ExercisesModule } from './modules/exercises/exercises.module';
import { HealthModule } from './modules/health/health.module';
import { HealthScreeningModule } from './modules/health-screening/health-screening.module';
import { PainReportsModule } from './modules/pain-reports/pain-reports.module';
import { ProgramsModule } from './modules/programs/programs.module';
import { TrackingModule } from './modules/tracking/tracking.module';
import { WorkoutsModule } from './modules/workouts/workouts.module';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        pinoHttp: {
          level: config.logLevel,
          genReqId: (req: IncomingMessage) =>
            (req.headers['x-request-id'] as string | undefined) ?? randomUUID(),
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.body.password',
              'req.body.newPassword',
              'req.body.currentPassword',
              'req.body.refreshToken',
              'req.body.token',
            ],
            censor: '[redacted]',
          },
          autoLogging: { ignore: (req: IncomingMessage) => req.url?.startsWith('/health') ?? false },
          transport: config.isProduction
            ? undefined
            : { target: 'pino-pretty', options: { colorize: true, singleLine: true } },
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        throttlers: [{ ttl: config.throttle.ttlSeconds * 1000, limit: config.throttle.limit }],
      }),
    }),
    PrismaModule,
    MailModule,
    StorageModule,
    AuditModule,
    NotificationsModule,
    HealthModule,
    HealthScreeningModule,
    AuthModule,
    ClientsModule,
    ExercisesModule,
    ProgramsModule,
    WorkoutsModule,
    CheckinsModule,
    TrackingModule,
    DashboardModule,
    MessagesModule,
    PainReportsModule,
  ],
  providers: [
    // Order matters: throttle -> authenticate -> authorise -> screening gate
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ScreeningClearedGuard },
    { provide: APP_INTERCEPTOR, useClass: TransformResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}

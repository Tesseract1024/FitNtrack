import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AppConfigService } from '@/config/app-config.service';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: AppConfigService) {
    super({
      log: config.isProduction
        ? [{ emit: 'event', level: 'error' }]
        : [
            { emit: 'event', level: 'warn' },
            { emit: 'event', level: 'error' },
          ],
      // Prisma's defaults (maxWait 2s, timeout 5s) assume a database on the
      // same network. Against a managed Postgres several hundred ms away, a
      // multi-statement interactive transaction (invite a client, accept an
      // invite, assign a program) blows through 5s and fails with P2028.
      transactionOptions: { maxWait: 15_000, timeout: 30_000 },
    });
  }

  async onModuleInit(): Promise<void> {
    // Prisma's event emitter types are strict; cast once here.
    const client = this as unknown as {
      $on(event: 'warn' | 'error', cb: (e: { message: string }) => void): void;
    };
    client.$on('warn', (e) => this.logger.warn(e.message));
    client.$on('error', (e) => this.logger.error(e.message));

    await this.$connect();
    this.logger.log('Database connection established');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

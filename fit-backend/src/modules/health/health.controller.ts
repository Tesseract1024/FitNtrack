import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '@/common/decorators';
import { PrismaService } from '@/infrastructure/prisma/prisma.service';
import { MailService } from '@/infrastructure/mail/mail.service';
import { StorageService } from '@/infrastructure/storage/storage.service';

/**
 * Served at /health, outside the API prefix, for uptime monitors and the
 * host's health check. Deliberately dependency-free (no terminus) - a
 * `SELECT 1` is all a readiness probe needs here.
 */
@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness: the process is running' })
  live() {
    return { status: 'ok', uptimeSeconds: Math.floor(process.uptime()) };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness: the database is reachable' })
  async ready() {
    const startedAt = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Database is not reachable');
    }
    return {
      status: 'ok',
      database: 'up',
      latencyMs: Date.now() - startedAt,
      uptimeSeconds: Math.floor(process.uptime()),
      // Optional subsystems: absent config disables a feature, it is not an outage.
      features: {
        photoUploads: this.storage.isConfigured ? 'enabled' : 'disabled (Supabase Storage not configured)',
        email: this.mail.isConfigured ? 'enabled' : 'disabled (invite links returned in API responses)',
      },
    };
  }

  @Get()
  check() {
    return this.ready();
  }
}

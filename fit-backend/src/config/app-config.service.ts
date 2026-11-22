import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvironmentVariables, NodeEnv } from './env.validation';

/**
 * Typed facade over ConfigService. Modules depend on this instead of reading
 * raw env keys, so renaming a variable is a one-file change.
 */
@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  private get<K extends keyof EnvironmentVariables>(key: K): EnvironmentVariables[K] {
    return this.config.get(key, { infer: true });
  }

  get nodeEnv(): NodeEnv {
    return this.get('NODE_ENV');
  }
  get isProduction(): boolean {
    return this.nodeEnv === NodeEnv.Production;
  }
  get isTest(): boolean {
    return this.nodeEnv === NodeEnv.Test;
  }
  get port(): number {
    return this.get('PORT');
  }
  get apiPrefix(): string {
    return this.get('API_PREFIX').replace(/^\/+|\/+$/g, '');
  }
  get logLevel(): string {
    return this.get('LOG_LEVEL');
  }
  get corsOrigins(): string[] {
    return this.get('CORS_ORIGINS')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  get supabase() {
    return {
      url: this.get('SUPABASE_URL'),
      serviceRoleKey: this.get('SUPABASE_SERVICE_ROLE_KEY'),
      storageBucket: this.get('SUPABASE_STORAGE_BUCKET'),
    };
  }

  /** False when Supabase Storage is not configured; photo uploads are then disabled. */
  get isStorageConfigured(): boolean {
    return Boolean(this.get('SUPABASE_URL')) && Boolean(this.get('SUPABASE_SERVICE_ROLE_KEY'));
  }

  get jwt() {
    return {
      accessSecret: this.get('JWT_ACCESS_SECRET'),
      accessTtl: this.get('JWT_ACCESS_TTL'),
      refreshSecret: this.get('JWT_REFRESH_SECRET'),
      refreshTtl: this.get('JWT_REFRESH_TTL'),
      impersonationTtl: this.get('JWT_IMPERSONATION_TTL'),
    };
  }

  get tokens() {
    return {
      inviteTtlHours: this.get('INVITE_TOKEN_TTL_HOURS'),
      passwordResetTtlMinutes: this.get('PASSWORD_RESET_TTL_MINUTES'),
    };
  }

  get appWebUrl(): string {
    return this.get('APP_WEB_URL').replace(/\/+$/, '');
  }

  get mail() {
    return {
      from: this.get('MAIL_FROM'),
      host: this.get('SMTP_HOST'),
      port: this.get('SMTP_PORT'),
      secure: this.get('SMTP_SECURE'),
      user: this.get('SMTP_USER'),
      pass: this.get('SMTP_PASS'),
    };
  }

  get throttle() {
    return {
      ttlSeconds: this.get('THROTTLE_TTL_SECONDS'),
      limit: this.get('THROTTLE_LIMIT'),
    };
  }
}

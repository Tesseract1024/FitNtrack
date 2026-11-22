import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
  validateSync,
  ValidationError,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

const toBool = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.toLowerCase() === 'true' : value;

/**
 * `.env` cannot express "absent": `FOO=` yields an empty string, and
 * class-validator's @IsOptional() only skips undefined/null. Without this,
 * every optional field would be validated against '' and fail.
 */
const emptyToUndefined = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/**
 * Every variable the application reads is declared here. Missing or malformed
 * values fail fast at boot instead of surfacing as a 500 at 3am.
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 4000;

  @IsString()
  API_PREFIX = 'api/v1';

  @IsString()
  LOG_LEVEL = 'info';

  @IsString()
  CORS_ORIGINS = '';

  // --- database -----------------------------------------------------------
  @IsString()
  @MinLength(1)
  DATABASE_URL!: string;

  @IsString()
  @MinLength(1)
  DIRECT_URL!: string;

  // --- supabase storage (OPTIONAL) ----------------------------------------
  // Only needed for progress photos and PHOTO check-in questions. Leave both
  // empty and the API runs normally; the photo endpoints return 503 with a
  // clear message. The database connection above is separate from these.
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUrl({ require_tld: false })
  SUPABASE_URL?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(1)
  SUPABASE_SERVICE_ROLE_KEY?: string;

  @IsString()
  SUPABASE_STORAGE_BUCKET = 'progress-photos';

  // --- auth ---------------------------------------------------------------
  @IsString()
  @MinLength(32, { message: 'JWT_ACCESS_SECRET must be at least 32 characters' })
  JWT_ACCESS_SECRET!: string;

  @IsString()
  JWT_ACCESS_TTL = '15m';

  @IsString()
  @MinLength(32, { message: 'JWT_REFRESH_SECRET must be at least 32 characters' })
  JWT_REFRESH_SECRET!: string;

  @IsString()
  JWT_REFRESH_TTL = '30d';

  @IsString()
  JWT_IMPERSONATION_TTL = '1h';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  INVITE_TOKEN_TTL_HOURS = 72;

  @Type(() => Number)
  @IsInt()
  @Min(5)
  PASSWORD_RESET_TTL_MINUTES = 30;

  @IsUrl({ require_tld: false })
  APP_WEB_URL = 'http://localhost:3000';

  // --- mail ---------------------------------------------------------------
  @IsString()
  MAIL_FROM = 'Fit N Track <no-reply@fitntrack.app>';

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @Type(() => Number)
  @IsInt()
  SMTP_PORT = 587;

  @Transform(toBool)
  @IsBoolean()
  SMTP_SECURE = false;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  SMTP_PASS?: string;

  // --- seed (read by prisma/seed.ts; validated here so typos are caught early)
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsEmail()
  ADMIN_EMAIL?: string;

  // --- rate limiting --------------------------------------------------------
  @Type(() => Number)
  @IsInt()
  @Min(1)
  THROTTLE_TTL_SECONDS = 60;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  THROTTLE_LIMIT = 120;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    // explicit @Type/@Transform only: implicit conversion turns "false" into true
    enableImplicitConversion: false,
    exposeDefaultValues: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false, whitelist: false });

  if (errors.length > 0) {
    const details = errors
      .map((e: ValidationError) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`)
      .join('\n  ');
    throw new Error(`Invalid environment configuration:\n  ${details}`);
  }

  // SMTP is optional on purpose: without it the API returns invite links and
  // temporary passwords to the admin instead of emailing them (zero-cost mode).
  // Supabase Storage is optional too: without it only photo uploads are off.
  if (Boolean(validated.SUPABASE_URL) !== Boolean(validated.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set together (or both left empty to disable photo uploads).',
    );
  }
  return validated;
}

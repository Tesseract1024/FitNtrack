import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Gender, UserStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsISO8601,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsTimeZone,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';
import { USERNAME_MESSAGE, USERNAME_RULE } from '@/common/utils/login.util';

export class ClientProfileDto {
  @ApiPropertyOptional({ example: '1992-04-18' })
  @IsOptional()
  @IsISO8601({ strict: true })
  dateOfBirth?: string;

  @ApiPropertyOptional({ enum: Gender })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiPropertyOptional({ example: 172.5 })
  @IsOptional()
  @IsNumber()
  @Min(50)
  @Max(260)
  heightCm?: number;

  @ApiPropertyOptional({ example: 82.4 })
  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(400)
  startingWeightKg?: number;

  @ApiPropertyOptional({ example: 75 })
  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(400)
  goalWeightKg?: number;

  @ApiPropertyOptional({ example: '2027-03-01' })
  @IsOptional()
  @IsISO8601({ strict: true })
  targetDate?: string;

  @ApiPropertyOptional({ example: 'Lose 8 kg and run 5k' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  goal?: string;

  @ApiPropertyOptional({ example: 'beginner' })
  @IsOptional()
  @IsIn(['beginner', 'intermediate', 'advanced'])
  experienceLevel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  injuriesNotes?: string;

  @ApiPropertyOptional({ example: 'Rahul (brother) +91 98xxxxxx' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  emergencyContact?: string;

  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @IsISO8601({ strict: true })
  startedAt?: string;
}

/**
 * Onboard a client. The account is active straight away and signs in with
 * `username` and the default password `<username>#713`.
 */
export class CreateClientDto {
  @ApiProperty({ example: 'client@example.com' })
  @IsEmail()
  @Transform(({ value }: { value: string }) => value?.trim().toLowerCase())
  email!: string;

  @ApiProperty({ example: 'Priya Sharma' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @Transform(({ value }: { value: string }) => value?.trim())
  fullName!: string;

  @ApiProperty({ example: 'priya', description: USERNAME_MESSAGE + '. The starting password is <username>#713.' })
  @IsString()
  @Matches(USERNAME_RULE, { message: USERNAME_MESSAGE })
  @Matches(/[a-z]/, { message: USERNAME_MESSAGE })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  username!: string;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'Invalid phone number' })
  phone?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ type: ClientProfileDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ClientProfileDto)
  profile?: ClientProfileDto;
}

/** Reset to the default password. `username` is only needed for a client who has no login yet. */
export class ResetClientPasswordDto {
  @ApiPropertyOptional({ example: 'priya', description: 'Only for clients created by the old invite link who have no username yet' })
  @IsOptional()
  @IsString()
  @Matches(USERNAME_RULE, { message: USERNAME_MESSAGE })
  @Matches(/[a-z]/, { message: USERNAME_MESSAGE })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  username?: string;
}

export class UpdateClientDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @Transform(({ value }: { value: string }) => value?.trim().toLowerCase())
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'Invalid phone number' })
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ type: ClientProfileDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ClientProfileDto)
  profile?: ClientProfileDto;
}

/** What a client may edit about themselves (no admin-only fields). */
export class UpdateMyProfileDto extends OmitType(PartialType(ClientProfileDto), [
  'startingWeightKg',
  'startedAt',
  'targetDate',
] as const) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'Invalid phone number' })
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsTimeZone()
  timezone?: string;
}

/** Confirms "Delete my account" by typing DELETE. */
export class DeleteMyAccountDto {
  @ApiProperty({ description: 'Must be "DELETE" to confirm account deletion', example: 'DELETE' })
  @IsString()
  @IsNotEmpty({ message: 'Type DELETE to confirm' })
  @MaxLength(32)
  confirmation!: string;
}

export class UpdateMySettingsDto {
  @ApiPropertyOptional({ enum: ['light', 'dark', 'system'] })
  @IsOptional()
  @IsIn(['light', 'dark', 'system'])
  theme?: 'light' | 'dark' | 'system';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  compactMode?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyCheckins?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyWorkouts?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyMessages?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyHealthAlerts?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyWeeklyDigest?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  quietHoursEnabled?: boolean;

  @ApiPropertyOptional({ example: '22:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Use HH:MM 24-hour time' })
  quietHoursStart?: string;

  @ApiPropertyOptional({ example: '07:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Use HH:MM 24-hour time' })
  quietHoursEnd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ enum: ['metric', 'imperial'] })
  @IsOptional()
  @IsIn(['metric', 'imperial'])
  units?: 'metric' | 'imperial';

  @ApiPropertyOptional({ enum: ['WEEKLY', 'MONTHLY'] })
  @IsOptional()
  @IsIn(['WEEKLY', 'MONTHLY'])
  defaultCheckinFrequency?: 'WEEKLY' | 'MONTHLY';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(15)
  @Max(600)
  defaultRestSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoSaveDrafts?: boolean;
}

export class ListClientsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search by name, email or username' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

export class ListDeletedClientsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search deleted clients by name, email or phone' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class RestoreClientDto {
  @ApiPropertyOptional({
    example: 'priya',
    description: 'Optional custom username. Auto-generated if omitted.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString({ message: USERNAME_MESSAGE })
  @Matches(USERNAME_RULE, { message: USERNAME_MESSAGE })
  @Matches(/[a-z]/, { message: USERNAME_MESSAGE })
  username?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Set true to reset password to <username>#713 on restore',
  })
  @IsOptional()
  @IsBoolean()
  resetPassword?: boolean;
}

export class CoachNoteDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  body!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;
}

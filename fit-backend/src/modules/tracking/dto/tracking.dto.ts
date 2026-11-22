import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PhotoPose } from '@prisma/client';
import { IsEnum, IsISO8601, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ALLOWED_IMAGE_TYPES } from '@/infrastructure/storage/storage.service';

export class UpsertDailyLogDto {
  @ApiPropertyOptional({ example: '2026-11-17', description: 'Defaults to today in the client timezone' })
  @IsOptional()
  @IsISO8601({ strict: true })
  logDate?: string;

  @ApiPropertyOptional({ example: 81.6 }) @IsOptional() @IsNumber() @Min(20) @Max(400) weightKg?: number;
  @ApiPropertyOptional({ example: 8500 }) @IsOptional() @IsInt() @Min(0) @Max(200_000) steps?: number;
  @ApiPropertyOptional({ example: 7.5 }) @IsOptional() @IsNumber() @Min(0) @Max(24) sleepHours?: number;
  @ApiPropertyOptional({ example: 2.5 }) @IsOptional() @IsNumber() @Min(0) @Max(20) waterLiters?: number;
  @ApiPropertyOptional({ example: 4, description: '1-5' }) @IsOptional() @IsInt() @Min(1) @Max(5) energyLevel?: number;
  @ApiPropertyOptional({ example: 4, description: '1-5' }) @IsOptional() @IsInt() @Min(1) @Max(5) moodLevel?: number;
  @ApiPropertyOptional({ example: 2, description: '1-5' }) @IsOptional() @IsInt() @Min(1) @Max(5) sorenessLevel?: number;
  @ApiPropertyOptional({ example: 45 }) @IsOptional() @IsInt() @Min(0) @Max(1440) activeMinutes?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class CreateMeasurementDto {
  @ApiProperty({ example: '2026-11-17' }) @IsISO8601({ strict: true }) measuredAt!: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(20) @Max(400) weightKg?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(80) bodyFatPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(10) @Max(100) neckCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(30) @Max(250) shouldersCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(30) @Max(250) chestCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(30) @Max(250) waistCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(30) @Max(250) hipsCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(10) @Max(100) leftArmCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(10) @Max(100) rightArmCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(20) @Max(150) leftThighCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(20) @Max(150) rightThighCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(10) @Max(100) leftCalfCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(10) @Max(100) rightCalfCm?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class RequestPhotoUploadDto {
  @ApiProperty({ enum: Object.keys(ALLOWED_IMAGE_TYPES), example: 'image/jpeg' })
  @IsIn(Object.keys(ALLOWED_IMAGE_TYPES))
  mimeType!: string;

  @ApiPropertyOptional({ enum: ['progress', 'checkin'], default: 'progress' })
  @IsOptional()
  @IsIn(['progress', 'checkin'])
  purpose?: 'progress' | 'checkin';
}

export class ConfirmPhotoDto {
  @ApiProperty({ description: 'storagePath returned by the upload request' })
  @IsString()
  @MaxLength(300)
  storagePath!: string;

  @ApiProperty({ example: '2026-11-17' }) @IsISO8601({ strict: true }) takenAt!: string;
  @ApiPropertyOptional({ enum: PhotoPose, default: PhotoPose.FRONT }) @IsOptional() @IsEnum(PhotoPose) pose?: PhotoPose;
  @ApiProperty({ example: 'image/jpeg' }) @IsIn(Object.keys(ALLOWED_IMAGE_TYPES)) mimeType!: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sizeBytes?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

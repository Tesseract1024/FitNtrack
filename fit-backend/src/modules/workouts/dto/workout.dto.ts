import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class StartSessionDto {
  @ApiPropertyOptional({ example: '2026-11-17', description: 'Defaults to today in the client timezone' })
  @IsOptional()
  @IsISO8601({ strict: true })
  scheduledDate?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Omit to start the program day scheduled for that date' })
  @IsOptional()
  @IsUUID()
  programDayId?: string;

  @ApiPropertyOptional({ description: 'Title for a free/custom session (no program day)' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;
}

export class SetLogDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() exerciseId!: string;
  @ApiProperty({ example: 1 }) @IsInt() @Min(1) @Max(50) setNumber!: number;
  @ApiPropertyOptional({ example: 10, nullable: true }) @IsOptional() @IsInt() @Min(0) @Max(1000) reps?: number | null;
  @ApiPropertyOptional({ example: 60, nullable: true }) @IsOptional() @IsNumber() @Min(0) @Max(1000) weightKg?: number | null;
  @ApiPropertyOptional({ example: 45, nullable: true }) @IsOptional() @IsInt() @Min(0) @Max(86400) durationSec?: number | null;
  @ApiPropertyOptional({ example: 1000, nullable: true }) @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) distanceM?: number | null;
  @ApiPropertyOptional({ example: 8, nullable: true }) @IsOptional() @IsNumber() @Min(1) @Max(10) rpe?: number | null;
  @ApiPropertyOptional({ default: false }) @IsOptional() @IsBoolean() isWarmup?: boolean;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() completed?: boolean;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(300) notes?: string | null;
}

export class SaveSetsDto {
  @ApiProperty({ type: [SetLogDto], description: 'Upserted by (exerciseId, setNumber)' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SetLogDto)
  sets!: SetLogDto[];
}

export class CompleteSessionDto {
  @ApiPropertyOptional({ example: 3600 }) @IsOptional() @IsInt() @Min(0) @Max(86400) durationSec?: number;
  @ApiPropertyOptional({ example: 4, description: '1-5' }) @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class SkipSessionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @MaxLength(500) notes?: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PainStatus, PainTiming } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';

export class CreatePainReportDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Optional workout session where pain occurred' })
  @IsOptional()
  @IsUUID()
  sessionId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Optional exercise linked to the discomfort' })
  @IsOptional()
  @IsUUID()
  exerciseId?: string;

  @ApiPropertyOptional({ example: '2026-11-29', description: 'Defaults to today in your timezone' })
  @IsOptional()
  @IsISO8601({ strict: true })
  reportedDate?: string;

  @ApiProperty({ example: 'Left shoulder' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  bodyArea!: string;

  @ApiProperty({ example: 6, minimum: 1, maximum: 10 })
  @IsInt()
  @Min(1)
  @Max(10)
  severity!: number;

  @ApiPropertyOptional({ enum: PainTiming, default: PainTiming.DURING_WORKOUT })
  @IsOptional()
  @IsEnum(PainTiming)
  timing?: PainTiming;

  @ApiPropertyOptional({ example: 'Sharp pinch on overhead press lockout' })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value))
  notes?: string;
}

export class ListPainReportsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PainStatus })
  @IsOptional()
  @IsEnum(PainStatus)
  status?: PainStatus;
}

export class RespondPainReportDto {
  @ApiPropertyOptional({ example: 'Drop overhead press for 1 week and swap to landmine press.' })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value))
  coachResponse?: string;

  @ApiPropertyOptional({ enum: PainStatus })
  @IsOptional()
  @IsEnum(PainStatus)
  status?: PainStatus;
}

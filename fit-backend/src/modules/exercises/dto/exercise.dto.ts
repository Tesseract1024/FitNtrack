import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { MuscleGroup } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';

export class CreateExerciseDto {
  @ApiProperty({ example: 'Barbell back squat' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @Transform(({ value }: { value: string }) => value?.trim())
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ description: 'Step-by-step cues shown to the client' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  instructions?: string;

  @ApiPropertyOptional({ enum: MuscleGroup, default: MuscleGroup.OTHER })
  @IsOptional()
  @IsEnum(MuscleGroup)
  muscleGroup?: MuscleGroup;

  @ApiPropertyOptional({ type: [String], example: ['GLUTES', 'CORE'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  secondaryMuscles?: string[];

  @ApiPropertyOptional({ example: 'Barbell, rack' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  equipment?: string;

  @ApiPropertyOptional({
    description: 'Any YouTube link (watch, youtu.be, shorts). The video id and thumbnail are derived automatically.',
    example: 'https://youtu.be/ultWZbUMPL8',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  @MaxLength(500)
  videoUrl?: string;

  @ApiPropertyOptional({ type: [String], example: ['compound', 'lower-body'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags?: string[];
}

export class UpdateExerciseDto extends PartialType(CreateExerciseDto) {}

export class ListExercisesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: MuscleGroup })
  @IsOptional()
  @IsEnum(MuscleGroup)
  muscleGroup?: MuscleGroup;

  @ApiPropertyOptional({ default: false, description: 'Include archived exercises' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === true || value === 'true')
  @IsBoolean()
  includeArchived?: boolean;
}

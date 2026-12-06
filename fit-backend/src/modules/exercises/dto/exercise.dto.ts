import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { MuscleGroup } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';
import { EXERCISE_FILE_TYPES, MAX_EXERCISE_FILE_BYTES } from '@/common/utils/exercise-file.util';

/** Step 1 of attaching a file: ask for a signed upload link. */
export class RequestExerciseFileUploadDto {
  @ApiProperty({ example: 'Hip mobility routine.pdf' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fileName!: string;

  @ApiProperty({ enum: Object.keys(EXERCISE_FILE_TYPES), example: 'application/pdf' })
  @IsIn(Object.keys(EXERCISE_FILE_TYPES), { message: 'Only PDF, Excel (.xlsx, .xls) and CSV files can be attached' })
  mimeType!: string;

  @ApiProperty({ example: 482133, description: `Bytes, at most ${MAX_EXERCISE_FILE_BYTES}` })
  @IsInt()
  @Min(1)
  @Max(MAX_EXERCISE_FILE_BYTES, { message: 'Files can be up to 15 MB' })
  sizeBytes!: number;
}

/** Step 3: the uploaded file, sent with create/update. */
export class ExerciseAttachmentDto {
  @ApiProperty({ example: 'library/0b8c...-....pdf', description: 'path returned by the upload request' })
  @IsString()
  @MaxLength(200)
  path!: string;

  @ApiProperty({ example: 'Hip mobility routine.pdf' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ enum: Object.keys(EXERCISE_FILE_TYPES) })
  @IsIn(Object.keys(EXERCISE_FILE_TYPES))
  mimeType!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(MAX_EXERCISE_FILE_BYTES)
  sizeBytes!: number;
}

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

  @ApiPropertyOptional({
    type: ExerciseAttachmentDto,
    nullable: true,
    description: 'A workout guide file uploaded first via POST /admin/exercises/file-upload-url. On update, null removes it.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExerciseAttachmentDto)
  attachment?: ExerciseAttachmentDto | null;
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

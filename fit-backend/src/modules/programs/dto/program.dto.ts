import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { AssignmentStatus, ProgramKind } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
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
import { PaginationQueryDto } from '@/common/dto/pagination.dto';

export class DayExerciseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  exerciseId!: string;

  @ApiPropertyOptional({ example: 'A', description: 'Exercises with the same group are a superset' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  supersetGroup?: string;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  @Max(50)
  targetSets!: number;

  @ApiProperty({ example: '8-12' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  targetReps!: string;

  @ApiPropertyOptional({ example: 60 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  targetWeightKg?: number;

  @ApiPropertyOptional({ example: 8 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(10)
  targetRpe?: number;

  @ApiPropertyOptional({ example: 90 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1800)
  restSeconds?: number;

  @ApiPropertyOptional({ example: '3-1-1-0' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  tempo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class ProgramDayDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(31)
  dayNumber!: number;

  @ApiProperty({ example: 'Upper body A' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isRestDay?: boolean;

  @ApiProperty({ type: [DayExerciseDto], description: 'Ordered list; order in the array is the order performed' })
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => DayExerciseDto)
  exercises!: DayExerciseDto[];
}

export class CreateProgramDto {
  @ApiProperty({ example: '4-day upper/lower' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @Transform(({ value }: { value: string }) => value?.trim())
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: 'Strength' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  goal?: string;

  @ApiPropertyOptional({ example: 8 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(104)
  durationWeeks?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Omit to create a reusable library TEMPLATE. Set to build a bespoke CLIENT_PLAN for one client ' +
      '(it has no source template, so template pushes never touch it).',
  })
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @ApiProperty({ type: [ProgramDayDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(31)
  @ValidateNested({ each: true })
  @Type(() => ProgramDayDto)
  days!: ProgramDayDto[];
}

class ProgramMetaDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) goal?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(104) durationWeeks?: number;
}

/** Metadata-only update. Days are replaced wholesale via PUT /days. */
export class UpdateProgramDto extends PartialType(ProgramMetaDto) {}

export class ReplaceDaysDto {
  @ApiProperty({ type: [ProgramDayDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(31)
  @ValidateNested({ each: true })
  @Type(() => ProgramDayDto)
  days!: ProgramDayDto[];
}

export class ListProgramsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: ProgramKind,
    default: ProgramKind.TEMPLATE,
    description: 'Defaults to TEMPLATE (the library). Use CLIENT_PLAN with clientId to list a client\'s plans.',
  })
  @IsOptional()
  @IsEnum(ProgramKind)
  kind?: ProgramKind;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only plans owned by this client (use with kind=CLIENT_PLAN)' })
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only plans snapshotted from this template' })
  @IsOptional()
  @IsUUID()
  sourceTemplateId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === true || value === 'true')
  @IsBoolean()
  includeArchived?: boolean;
}

export class DuplicateProgramDto {
  @ApiPropertyOptional({ description: 'Name for the copy. Defaults to "<original> (copy)".' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;
}

export class PushTemplateDto {
  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description:
      'Clients to update. Omit to target every client with an active assignment from this template.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  clientIds?: string[];

  @ApiPropertyOptional({
    default: false,
    description:
      'Plans you have tailored since assigning are skipped unless this is true. Check the diff first.',
  })
  @IsOptional()
  @IsBoolean()
  acknowledgeOverwrite?: boolean;
}

export enum AssignmentDurationUnit {
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
}

export class AssignProgramDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Target client id (omit when assignToAll is true)' })
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Assign this template to every ACTIVE client at once',
  })
  @IsOptional()
  @IsBoolean()
  assignToAll?: boolean;

  @ApiProperty({ example: '2026-11-17' })
  @IsISO8601({ strict: true })
  startDate!: string;

  @ApiPropertyOptional({ example: '2027-01-11' })
  @IsOptional()
  @IsISO8601({ strict: true })
  endDate?: string;

  @ApiPropertyOptional({ enum: AssignmentDurationUnit, description: 'Calculate endDate from startDate in weeks or months' })
  @IsOptional()
  @IsEnum(AssignmentDurationUnit)
  durationUnit?: AssignmentDurationUnit;

  @ApiPropertyOptional({ example: 1, description: 'Number of weeks or months when durationUnit is set' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(52)
  durationCount?: number;

  @ApiPropertyOptional({
    type: [Number],
    example: [1, 3, 5],
    description: 'ISO weekdays (1=Mon..7=Sun) the client trains, or [] for flexible (any day within the period).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  trainingWeekdays?: number[];

  @ApiPropertyOptional({
    description:
      "Name for the client's copy of the plan. Defaults to the template's name. Ignored when assigning an existing client plan.",
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  planName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Mark any other ACTIVE assignment for this client as COMPLETED',
  })
  @IsOptional()
  @IsBoolean()
  replaceActive: boolean = true;
}

export class UpdateAssignmentDto {
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) startDate?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsISO8601({ strict: true }) endDate?: string | null;

  @ApiPropertyOptional({ enum: AssignmentDurationUnit })
  @IsOptional()
  @IsEnum(AssignmentDurationUnit)
  durationUnit?: AssignmentDurationUnit;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(52)
  durationCount?: number;

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  trainingWeekdays?: number[];

  @ApiPropertyOptional({ enum: AssignmentStatus })
  @IsOptional()
  @IsEnum(AssignmentStatus)
  status?: AssignmentStatus;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

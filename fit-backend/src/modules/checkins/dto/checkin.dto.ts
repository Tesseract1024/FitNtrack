import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { CheckinFrequency, QuestionType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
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

export class CheckinQuestionDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Keep the id to preserve answer history when editing' })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: 'How was your sleep?' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  label!: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) helpText?: string;

  @ApiProperty({ enum: QuestionType })
  @IsEnum(QuestionType)
  type!: QuestionType;

  @ApiPropertyOptional({ type: [String], description: 'For SINGLE_CHOICE' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  options?: string[];

  @ApiPropertyOptional({ example: 'kg' }) @IsOptional() @IsString() @MaxLength(20) unit?: string;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isRequired?: boolean;
  @ApiPropertyOptional({ default: false, description: 'Chart this numeric question over time' })
  @IsOptional()
  @IsBoolean()
  isMetric?: boolean;
}

export class CreateCheckinTemplateDto {
  @ApiProperty({ example: 'Monthly review' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @Transform(({ value }: { value: string }) => value?.trim())
  name!: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string;

  @ApiPropertyOptional({ enum: CheckinFrequency, default: CheckinFrequency.MONTHLY })
  @IsOptional()
  @IsEnum(CheckinFrequency)
  frequency?: CheckinFrequency;

  @ApiPropertyOptional({ example: 7, description: 'ISO weekday due for WEEKLY check-ins (1=Mon..7=Sun)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  dueWeekday?: number | null;

  @ApiPropertyOptional({ example: 1, description: 'Day of month due for MONTHLY check-ins (1..31, clamped to month length)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dueDayOfMonth?: number | null;

  @ApiPropertyOptional({ default: false, description: 'Applies to every active client' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiProperty({ type: [CheckinQuestionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => CheckinQuestionDto)
  questions!: CheckinQuestionDto[];
}

export class UpdateCheckinTemplateDto extends PartialType(CreateCheckinTemplateDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AssignTemplateDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  clientIds!: string[];
}

export class CheckinAnswerDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() questionId!: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() valueNumber?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) valueText?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() valueBool?: boolean;
  @ApiPropertyOptional({ description: 'Storage path returned by the photo upload endpoint' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  valuePath?: string;
}

export class SubmitCheckinDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() templateId!: string;

  @ApiPropertyOptional({ example: '2026-11-17', description: 'Defaults to today in the client timezone' })
  @IsOptional()
  @IsISO8601({ strict: true })
  forDate?: string;

  @ApiProperty({ type: [CheckinAnswerDto] })
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => CheckinAnswerDto)
  answers!: CheckinAnswerDto[];

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) clientNotes?: string;
}

export class ReviewCheckinDto {
  @ApiPropertyOptional({ description: 'Reply shown to the client' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  coachReply?: string;
}

export class ListSubmissionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() templateId?: string;
  @ApiPropertyOptional({ description: 'true = only awaiting coach review' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean()
  unreviewed?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) to?: string;
}

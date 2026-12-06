import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ScreeningStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

const trimOrUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? (value.trim() ? value.trim() : undefined) : value;

export class SubmitHealthScreeningDto {
  @ApiProperty() @IsBoolean() q1HeartProblems!: boolean;
  @ApiProperty() @IsBoolean() q2ChestPain!: boolean;
  @ApiProperty() @IsBoolean() q3DizzinessFainting!: boolean;
  @ApiProperty() @IsBoolean() q4JointMuscleBack!: boolean;
  @ApiProperty() @IsBoolean() q5HealthCondition!: boolean;
  @ApiProperty() @IsBoolean() q6Medication!: boolean;
  @ApiProperty() @IsBoolean() q7RecentSurgeryInjury!: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(1000)
  currentInjuriesDiscomfort?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(2000)
  additionalNotes?: string;

  @ApiProperty() @IsBoolean() confirmHonestAnswers!: boolean;
  @ApiProperty() @IsBoolean() confirmInjuryRisk!: boolean;
  @ApiProperty() @IsBoolean() confirmInformCoach!: boolean;

  @ApiProperty({ description: 'true = I Agree and Continue; false = I Don\'t Agree' })
  @IsBoolean()
  agreed!: boolean;
}

export class ReviewHealthScreeningDto {
  @ApiProperty({
    enum: [
      ScreeningStatus.NEEDS_FOLLOW_UP,
      ScreeningStatus.AWAITING_MEDICAL_CLEARANCE,
      ScreeningStatus.CLEARED,
      ScreeningStatus.DECLINED,
    ],
  })
  @IsEnum(ScreeningStatus)
  status!: ScreeningStatus;

  @ApiPropertyOptional({ maxLength: 2000, description: 'Private coach notes (never shown to clients)' })
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(2000)
  coachReviewNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  medicalClearanceRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  medicalClearanceReceived?: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(1000)
  medicalClearanceNotes?: string;

  @ApiPropertyOptional({ example: '2026-12-07' })
  @IsOptional()
  @IsISO8601({ strict: true })
  medicalClearanceDate?: string;
}

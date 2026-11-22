import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { TRACKER_RANGES, type TrackerRange } from './client-tracker.service';

export class TrackerQueryDto {
  @ApiPropertyOptional({ enum: TRACKER_RANGES, default: 30, description: 'Window length in days' })
  @IsOptional()
  @Type(() => Number)
  @IsIn([...TRACKER_RANGES], { message: 'days must be 7, 30 or 90' })
  days?: TrackerRange;
}

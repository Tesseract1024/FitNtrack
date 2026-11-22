import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Only the text. There is no recipient field: the server decides the thread. */
export class SendMessageDto {
  @ApiProperty({ example: 'Great session today 💪', description: 'Up to 2000 characters; emojis welcome' })
  @IsString()
  @IsNotEmpty({ message: 'Write a message first' })
  // Generous UTF-16 limit here; the service enforces 2000 visible characters.
  @MaxLength(8000)
  body!: string;
}

export class MessagesQueryDto {
  @ApiPropertyOptional({ description: 'Return messages older than this time (for "load earlier")' })
  @IsOptional()
  @IsISO8601()
  before?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

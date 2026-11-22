import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UsernameType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PASSWORD_MESSAGE, PASSWORD_RULE, USERNAME_MESSAGE, USERNAME_RULE } from '@/common/utils/login.util';

export class LoginDto {
  @ApiProperty({ description: 'Username, email or mobile number', example: 'nidhi' })
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }: { value: string }) => value?.trim())
  identifier!: string;

  @ApiProperty({ example: 'Str0ngPassword!' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class LogoutDto {
  @ApiPropertyOptional({ description: 'Refresh token to revoke. Omit to revoke all sessions.' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  refreshToken?: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  newPassword!: string;
}

export class ForgotPasswordDto {
  @ApiProperty()
  @IsEmail()
  @Transform(({ value }: { value: string }) => value?.trim().toLowerCase())
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token!: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  newPassword!: string;
}

export class TokenPairResponse {
  @ApiProperty() accessToken!: string;
  @ApiProperty() refreshToken!: string;
  @ApiProperty({ description: 'Access token lifetime in seconds' }) expiresIn!: number;
  @ApiProperty({ example: 'Bearer' }) tokenType!: 'Bearer';
}

/**
 * Choose what to sign in with. Exactly one option:
 * - EMAIL or PHONE: `username` must be left out (it is taken from the account).
 * - CUSTOM: `username` is required.
 */
export class ChangeUsernameDto {
  @ApiProperty({ enum: UsernameType, example: UsernameType.CUSTOM })
  @IsEnum(UsernameType, { message: 'Choose email, mobile number or a custom username' })
  type!: UsernameType;

  @ApiPropertyOptional({ example: 'nidhi_k', description: 'Required for CUSTOM, not allowed otherwise' })
  @ValidateIf((o: ChangeUsernameDto) => o.type === UsernameType.CUSTOM)
  @IsString({ message: 'Enter a username' })
  @Matches(USERNAME_RULE, { message: USERNAME_MESSAGE })
  @Matches(/[a-z]/, { message: USERNAME_MESSAGE })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  username?: string;
  // When EMAIL or PHONE is chosen, a typed username is rejected by the service.
}

export class PasswordSuggestionResponse {
  @ApiProperty({ example: 'k7Rm2pXq9Tde' }) password!: string;
}

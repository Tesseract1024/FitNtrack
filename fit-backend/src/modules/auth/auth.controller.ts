import { Body, Controller, Get, Header, HttpCode, HttpStatus, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, Public, RequestMetadata, ResponseMessage, SkipScreeningCheck } from '@/common/decorators';
import type { RequestMeta } from '@/common/decorators/request-meta.decorator';
import { NotImpersonatingGuard } from '@/common/guards/not-impersonating.guard';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  ChangeUsernameDto,
  ForgotPasswordDto,
  LoginDto,
  LogoutDto,
  PasswordSuggestionResponse,
  RefreshTokenDto,
  ResetPasswordDto,
  TokenPairResponse,
} from './dto/auth.dto';

// Tight limits on credential endpoints: 10 attempts per minute per IP.
const CREDENTIAL_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('Auth')
@SkipScreeningCheck()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(CREDENTIAL_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with username, email or mobile number + password' })
  @ResponseMessage('Signed in')
  login(@Body() dto: LoginDto, @RequestMetadata() meta: RequestMeta) {
    return this.auth.login(dto, meta);
  }

  @Public()
  @Throttle(CREDENTIAL_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange a refresh token for a new token pair (rotating)' })
  @ApiOkResponse({ type: TokenPairResponse })
  @ResponseMessage('Token refreshed')
  refresh(@Body() dto: RefreshTokenDto, @RequestMetadata() meta: RequestMeta) {
    return this.auth.refresh(dto.refreshToken, meta);
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke the given refresh token, or all sessions when omitted' })
  @ResponseMessage('Signed out')
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: LogoutDto,
    @RequestMetadata() meta: RequestMeta,
  ) {
    await this.auth.logout(user, dto.refreshToken, meta);
    return null;
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Current session user (includes impersonation info)' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user);
  }

  @ApiBearerAuth()
  @UseGuards(NotImpersonatingGuard)
  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change own password (signs out other devices)' })
  @ResponseMessage('Password changed')
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @RequestMetadata() meta: RequestMeta,
  ) {
    await this.auth.changePassword(user, dto, meta);
    return null;
  }

  @ApiBearerAuth()
  @Get('password/suggestion')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A strong random password the user may use instead of typing one (optional)' })
  @ApiOkResponse({ type: PasswordSuggestionResponse })
  suggestPassword() {
    return this.auth.suggestPassword();
  }

  @ApiBearerAuth()
  @UseGuards(NotImpersonatingGuard)
  @Patch('username')
  @ApiOperation({
    summary: 'Choose what to sign in with',
    description:
      'type EMAIL: sign in with the account email. type PHONE: sign in with the mobile number. ' +
      'type CUSTOM: sign in with `username`. `username` is required for CUSTOM and refused for EMAIL and PHONE.',
  })
  @ResponseMessage('Username updated')
  changeUsername(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangeUsernameDto,
    @RequestMetadata() meta: RequestMeta,
  ) {
    return this.auth.changeUsername(user, dto, meta);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password reset email (always returns 200)' })
  @ResponseMessage('If that email exists, a reset link has been sent')
  async forgotPassword(@Body() dto: ForgotPasswordDto, @RequestMetadata() meta: RequestMeta) {
    await this.auth.forgotPassword(dto, meta);
    return null;
  }

  @Public()
  @Throttle(CREDENTIAL_THROTTLE)
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete a password reset using the emailed token' })
  @ResponseMessage('Password reset. You can now sign in.')
  async resetPassword(@Body() dto: ResetPasswordDto, @RequestMetadata() meta: RequestMeta) {
    await this.auth.resetPassword(dto, meta);
    return null;
  }
}

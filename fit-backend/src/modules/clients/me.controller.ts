import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { AuthenticatedUser } from '@/common/auth/jwt-payload.interface';
import { CurrentUser, RequestMetadata, ResponseMessage, Roles, SkipScreeningCheck } from '@/common/decorators';
import type { RequestMeta } from '@/common/decorators/request-meta.decorator';
import { NotImpersonatingGuard } from '@/common/guards/not-impersonating.guard';
import { ClientsService } from './clients.service';
import { DeleteMyAccountDto, UpdateMyProfileDto, UpdateMySettingsDto } from './dto/client.dto';

/** Client-facing profile endpoints (also reachable by an admin impersonating a client). */
@ApiTags('Me')
@ApiBearerAuth()
// Self-scoped: every handler reads the user id from the token, never from the
// request, so ADMIN here sees only the admin's own training data. Coaches train
// too; an admin needs no second account to use the client side of the app.
@Roles(Role.CLIENT, Role.ADMIN)
@SkipScreeningCheck()
@Controller('me')
export class MeController {
  constructor(private readonly clients: ClientsService) {}

  @Get('profile')
  @ApiOperation({ summary: 'My account and profile' })
  getProfile(@CurrentUser('id') userId: string) {
    return this.clients.getMe(userId);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update my profile' })
  @ResponseMessage('Profile updated')
  updateProfile(@CurrentUser('id') userId: string, @Body() dto: UpdateMyProfileDto) {
    return this.clients.updateMe(userId, dto);
  }

  @Get('settings')
  @ApiOperation({ summary: 'My theme, notification, and coaching settings' })
  getSettings(@CurrentUser('id') userId: string) {
    return this.clients.getMySettings(userId);
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Update my theme, notification, and coaching settings' })
  @ResponseMessage('Settings saved')
  updateSettings(@CurrentUser('id') userId: string, @Body() dto: UpdateMySettingsDto) {
    return this.clients.updateMySettings(userId, dto);
  }

  @Post('account/delete')
  @Roles(Role.CLIENT)
  @UseGuards(NotImpersonatingGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete my account (clients only)',
    description:
      'Confirm by typing DELETE. The account is removed exactly like the admin Remove action: ' +
      'signed out everywhere, cannot sign in, username released. Nothing is erased: the coach can restore ' +
      'the client, with their history, from Deleted Accounts.',
  })
  @ResponseMessage('Your account has been deleted')
  async deleteMyAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DeleteMyAccountDto,
    @RequestMetadata() meta: RequestMeta,
  ) {
    await this.clients.deleteMyAccount(user, dto.confirmation, meta);
    return null;
  }
}

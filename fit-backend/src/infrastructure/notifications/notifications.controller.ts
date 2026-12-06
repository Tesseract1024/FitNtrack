import { Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, ParseUUIDPipe, Post, Query, UseGuards, DefaultValuePipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser, ResponseMessage, Roles, SkipScreeningCheck } from '@/common/decorators';
import { NotImpersonatingGuard } from '@/common/guards/not-impersonating.guard';
import { NotificationsService } from './notifications.service';

/** The bell. Self-scoped: the user id always comes from the token. */
@ApiTags('Me - Notifications')
@ApiBearerAuth()
@SkipScreeningCheck()
@Roles(Role.CLIENT, Role.ADMIN)
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'My notifications, newest first (last 60 days), with the unread count' })
  list(@CurrentUser('id') userId: string, @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number) {
    return this.notifications.list(userId, limit);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'How many unread notifications (for the bell badge)' })
  unread(@CurrentUser('id') userId: string) {
    return this.notifications.unreadCount(userId);
  }

  // Reading marks are the real user's own; a coach viewing as a client must not clear them.
  @Post('read-all')
  @UseGuards(NotImpersonatingGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all my notifications as read' })
  @ResponseMessage('All read')
  async readAll(@CurrentUser('id') userId: string) {
    await this.notifications.markAllRead(userId);
    return null;
  }

  @Post(':id/read')
  @UseGuards(NotImpersonatingGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark one notification as read' })
  @ResponseMessage('Read')
  async read(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.notifications.markRead(userId, id);
    return null;
  }
}

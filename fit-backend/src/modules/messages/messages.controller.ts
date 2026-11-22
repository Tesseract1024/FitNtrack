import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { CurrentUser, ResponseMessage, Roles } from '@/common/decorators';
import { NotImpersonatingGuard } from '@/common/guards/not-impersonating.guard';
import { MessagesQueryDto, SendMessageDto } from './dto/message.dto';
import { MessagesService } from './messages.service';

const SEND_LIMIT = { default: { limit: 30, ttl: 60_000 } };

/**
 * Client side: always the caller's own thread with the coach. There is no
 * recipient or thread id in any route or body, so a client can only reach the coach.
 */
@ApiTags('Me - Messages')
@ApiBearerAuth()
@Roles(Role.CLIENT)
@Controller('me/messages')
export class MeMessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  @ApiOperation({ summary: 'My conversation with my coach (oldest first; use ?before to load earlier)' })
  list(@CurrentUser('id') clientId: string, @Query() q: MessagesQueryDto) {
    return this.messages.listForClient(clientId, q.before, q.limit);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Coach messages I have not read yet' })
  unread(@CurrentUser('id') clientId: string) {
    return this.messages.unreadForClient(clientId);
  }

  // A coach viewing the app as this client must not write in the client's name.
  @Post()
  @UseGuards(NotImpersonatingGuard)
  @Throttle(SEND_LIMIT)
  @ApiOperation({ summary: 'Send a message to my coach' })
  @ResponseMessage('Message sent')
  send(@CurrentUser('id') clientId: string, @Body() dto: SendMessageDto) {
    return this.messages.sendAsClient(clientId, dto.body);
  }

  @Post('read')
  @UseGuards(NotImpersonatingGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mark my coach's messages as read" })
  read(@CurrentUser('id') clientId: string) {
    return this.messages.markReadByClient(clientId);
  }
}

/** Coach side: every client's thread. */
@ApiTags('Admin - Messages')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/messages')
export class AdminMessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  @ApiOperation({ summary: 'All clients with their latest message and unread count' })
  conversations() {
    return this.messages.conversations();
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Client messages no coach has read yet' })
  unread() {
    return this.messages.unreadForCoach();
  }

  @Get(':clientId')
  @ApiOperation({ summary: 'The conversation with one client (oldest first; ?before to load earlier)' })
  thread(@Param('clientId', ParseUUIDPipe) clientId: string, @Query() q: MessagesQueryDto) {
    return this.messages.threadForCoach(clientId, q.before, q.limit);
  }

  @Post(':clientId')
  @Throttle(SEND_LIMIT)
  @ApiOperation({ summary: 'Send a message to a client' })
  @ResponseMessage('Message sent')
  send(
    @CurrentUser('id') coachId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messages.sendAsCoach(coachId, clientId, dto.body);
  }

  @Post(':clientId/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mark this client's messages as read" })
  read(@Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.messages.markReadByCoach(clientId);
  }
}

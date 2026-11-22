import { Module } from '@nestjs/common';
import { AdminMessagesController, MeMessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

@Module({
  controllers: [MeMessagesController, AdminMessagesController],
  providers: [MessagesService],
})
export class MessagesModule {}

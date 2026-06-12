import { Module } from '@nestjs/common';
import { MessagesService } from './messages.service';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  controllers: [RoomsController],
  providers: [RoomsService, MessagesService],
  exports: [RoomsService, MessagesService],
})
export class RoomsModule {}

import { Module } from '@nestjs/common';
import { PersonSkillsModule } from '../person-skills/person-skills.module';
import { RoomsModule } from '../rooms/rooms.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [RoomsModule, PersonSkillsModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/jwt-auth.guard';
import { AddMemberDto, CreateRoomDto, RenameRoomDto } from './dto/room.dto';
import { MessagesService } from './messages.service';
import { RoomsService } from './rooms.service';

@Controller('rooms')
export class RoomsController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly messages: MessagesService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.rooms.listRooms(user.userId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRoomDto) {
    return this.rooms.createRoom(user.userId, dto.name);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rooms.roomDetail(user.userId, id);
  }

  @Patch(':id')
  rename(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: RenameRoomDto,
  ) {
    return this.rooms.renameRoom(user.userId, id, dto.name);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rooms.deleteRoom(user.userId, id);
  }

  @Post(':id/members')
  addMember(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AddMemberDto,
  ) {
    return this.rooms.addMember(user.userId, id, dto);
  }

  @Delete(':id/members/:memberId')
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
  ) {
    return this.rooms.removeMember(user.userId, id, memberId);
  }

  /** 房间历史消息（升序返回，limit 默认 100，最大 500） */
  @Get(':id/messages')
  async history(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('limit') limit?: string,
  ) {
    await this.rooms.ensureOwned(user.userId, id);
    return this.messages.history(id, Math.min(Number(limit) || 100, 500));
  }
}

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatRoom, MemberType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AddMemberDto } from './dto/room.dto';

/** 每房间 AI 成员上限（MVP 固定） */
export const MAX_AI_PER_ROOM = 10;
/** @全部AI 固定关键字 */
export const MENTION_ALL_KEYWORD = '全部AI';

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  async listRooms(userId: string) {
    return this.prisma.chatRoom.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { members: true } } },
    });
  }

  async createRoom(userId: string, name: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return this.prisma.chatRoom.create({
      data: {
        userId,
        name,
        // 房主本人自动入座
        members: {
          create: {
            memberType: MemberType.USER,
            memberId: userId,
            displayName: user.nickname ?? '我',
          },
        },
      },
    });
  }

  async renameRoom(userId: string, roomId: string, name: string) {
    await this.ensureOwned(userId, roomId);
    return this.prisma.chatRoom.update({ where: { id: roomId }, data: { name } });
  }

  async deleteRoom(userId: string, roomId: string) {
    await this.ensureOwned(userId, roomId);
    await this.prisma.chatRoom.delete({ where: { id: roomId } }); // 级联删成员与消息
    return { ok: true };
  }

  /** 房间详情：成员列表（含 AI 类型 / 启用态信息） */
  async roomDetail(userId: string, roomId: string) {
    const room = await this.ensureOwned(userId, roomId);
    const members = await this.prisma.roomMember.findMany({
      where: { roomId },
      orderBy: { createdAt: 'asc' },
    });

    // 补充 AI 成员的元信息（tier / enabled / 图标）
    const platformIds = members
      .filter((m) => m.memberType === MemberType.PLATFORM_AI)
      .map((m) => m.memberId);
    const privateIds = members
      .filter((m) => m.memberType === MemberType.PRIVATE_AI)
      .map((m) => m.memberId);

    const [platformModels, privateModels] = await Promise.all([
      this.prisma.platformModel.findMany({ where: { id: { in: platformIds } } }),
      this.prisma.privateModel.findMany({ where: { id: { in: privateIds } } }),
    ]);

    const enriched = members.map((m) => {
      if (m.memberType === MemberType.PLATFORM_AI) {
        const model = platformModels.find((p) => p.id === m.memberId);
        return {
          ...m,
          tier: model?.tier ?? null,
          enabled: model?.enabled ?? false,
          iconUrl: model?.iconUrl ?? null,
        };
      }
      if (m.memberType === MemberType.PRIVATE_AI) {
        const model = privateModels.find((p) => p.id === m.memberId);
        return { ...m, tier: null, enabled: model?.enabled ?? false, iconUrl: null };
      }
      return { ...m, tier: null, enabled: true, iconUrl: null };
    });

    return { ...room, members: enriched };
  }

  /** 添加 AI 成员：校验归属、10 个上限、展示名唯一 */
  async addMember(userId: string, roomId: string, dto: AddMemberDto) {
    await this.ensureOwned(userId, roomId);

    let displayName: string;
    if (dto.memberType === 'PLATFORM_AI') {
      const model = await this.prisma.platformModel.findFirst({
        where: { id: dto.memberId, enabled: true },
      });
      if (!model) throw new NotFoundException('平台模型不存在或已禁用');
      displayName = model.displayName;
    } else {
      // 私有模型仅本人可加入自己的房间
      const model = await this.prisma.privateModel.findFirst({
        where: { id: dto.memberId, userId, enabled: true },
      });
      if (!model) throw new NotFoundException('私有模型不存在或已停用');
      displayName = model.nickname;
    }

    if (displayName.trim().toLowerCase() === MENTION_ALL_KEYWORD.toLowerCase()) {
      throw new BadRequestException(`展示名不能为保留关键字「${MENTION_ALL_KEYWORD}」`);
    }

    const aiCount = await this.prisma.roomMember.count({
      where: { roomId, memberType: { in: [MemberType.PLATFORM_AI, MemberType.PRIVATE_AI] } },
    });
    if (aiCount >= MAX_AI_PER_ROOM) {
      throw new BadRequestException(`每个房间最多加入 ${MAX_AI_PER_ROOM} 个 AI`);
    }

    // 同房间禁止重名展示名（@ 精确匹配需要），大小写不敏感
    const dup = await this.prisma.roomMember.findFirst({
      where: { roomId, displayName: { equals: displayName, mode: 'insensitive' } },
    });
    if (dup) throw new ConflictException(`房间内已存在同名成员「${displayName}」`);

    try {
      return await this.prisma.roomMember.create({
        data: {
          roomId,
          memberType: dto.memberType,
          memberId: dto.memberId,
          displayName,
        },
      });
    } catch {
      throw new ConflictException('该 AI 已在房间中');
    }
  }

  async removeMember(userId: string, roomId: string, memberRecordId: string) {
    await this.ensureOwned(userId, roomId);
    const member = await this.prisma.roomMember.findFirst({
      where: { id: memberRecordId, roomId },
    });
    if (!member) throw new NotFoundException('成员不存在');
    if (member.memberType === MemberType.USER) {
      throw new BadRequestException('不能移除房主本人');
    }
    await this.prisma.roomMember.delete({ where: { id: memberRecordId } });
    return { ok: true };
  }

  /** 房间归属校验：仅房主可访问，跨用户 404 */
  async ensureOwned(userId: string, roomId: string): Promise<ChatRoom> {
    const room = await this.prisma.chatRoom.findFirst({ where: { id: roomId, userId } });
    if (!room) throw new NotFoundException('聊天室不存在');
    return room;
  }
}

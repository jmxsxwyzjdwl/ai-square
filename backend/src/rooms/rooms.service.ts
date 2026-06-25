import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatRoom, GroupType, MemberType, SpeechMode } from '@prisma/client';
import {
  applySpeechMode,
  getExpertWorkflowTemplate,
} from '../config/group-product';
import { PrismaService } from '../prisma/prisma.service';
import { AddMemberDto, CreateRoomDto, UpdateMemberDto, UpdateRoomDto } from './dto/room.dto';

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

  async createRoom(userId: string, dto: CreateRoomDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const groupType = dto.groupType ?? GroupType.ROLE;
    let speechMode = dto.speechMode ?? SpeechMode.SMART;
    let workflowTemplateId = dto.workflowTemplateId ?? null;

    if (groupType === GroupType.EXPERT) {
      const template = getExpertWorkflowTemplate(workflowTemplateId ?? 'expert_consult');
      if (!template) {
        throw new BadRequestException('专家群工作流模板不存在');
      }
      workflowTemplateId = template.id;
      if (!dto.speechMode) speechMode = template.defaultSpeechMode;
    } else {
      workflowTemplateId = null;
    }

    const room = await this.prisma.chatRoom.create({
      data: {
        userId,
        name: dto.name,
        description: dto.description?.trim() ?? '',
        groupType,
        speechMode,
        workflowTemplateId,
        members: {
          create: {
            memberType: MemberType.USER,
            memberId: userId,
            displayName: user.nickname ?? '我',
          },
        },
      },
    });

    if (dto.members?.length) {
      for (const member of dto.members) {
        await this.addMember(userId, room.id, member);
      }
    }

    return room;
  }

  async updateRoom(userId: string, roomId: string, dto: UpdateRoomDto) {
    const room = await this.ensureOwned(userId, roomId);
    if (room.groupType === GroupType.EXPERT && dto.workflowTemplateId) {
      const template = getExpertWorkflowTemplate(dto.workflowTemplateId);
      if (!template) throw new BadRequestException('专家群工作流模板不存在');
    }
    if (room.groupType === GroupType.ROLE && dto.workflowTemplateId) {
      throw new BadRequestException('角色群不支持工作流模板');
    }

    return this.prisma.chatRoom.update({
      where: { id: roomId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.speechMode !== undefined ? { speechMode: dto.speechMode } : {}),
        ...(dto.workflowTemplateId !== undefined
          ? { workflowTemplateId: dto.workflowTemplateId }
          : {}),
        ...(dto.directorMemberId !== undefined
          ? { directorMemberId: dto.directorMemberId || null }
          : {}),
      },
    });
  }

  /** 兼容旧接口：仅重命名 */
  async renameRoom(userId: string, roomId: string, name: string) {
    return this.updateRoom(userId, roomId, { name });
  }

  async deleteRoom(userId: string, roomId: string) {
    await this.ensureOwned(userId, roomId);
    await this.prisma.chatRoom.delete({ where: { id: roomId } });
    return { ok: true };
  }

  /** 房间详情：成员列表（含 AI 类型 / 启用态信息） */
  async roomDetail(userId: string, roomId: string) {
    const room = await this.ensureOwned(userId, roomId);
    const members = await this.prisma.roomMember.findMany({
      where: { roomId },
      orderBy: { createdAt: 'asc' },
    });

    const platformIds = members
      .filter((m) => m.memberType === MemberType.PLATFORM_AI)
      .map((m) => m.memberId);
    const privateIds = members
      .filter((m) => m.memberType === MemberType.PRIVATE_AI)
      .map((m) => m.memberId);
    const roleIds = members
      .filter((m) => m.memberType === MemberType.AI_ROLE)
      .map((m) => m.memberId);

    const [platformModels, privateModels, aiRoles] = await Promise.all([
      this.prisma.platformModel.findMany({ where: { id: { in: platformIds } } }),
      this.prisma.privateModel.findMany({ where: { id: { in: privateIds } } }),
      this.prisma.aiRole.findMany({ where: { id: { in: roleIds } } }),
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
      if (m.memberType === MemberType.AI_ROLE) {
        const role = aiRoles.find((r) => r.id === m.memberId);
        return { ...m, tier: null, enabled: role?.enabled ?? false, iconUrl: role?.avatar ?? null };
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
    } else if (dto.memberType === 'AI_ROLE') {
      const role = await this.prisma.aiRole.findFirst({
        where: { id: dto.memberId, userId, enabled: true },
      });
      if (!role) throw new NotFoundException('AI 角色不存在或已停用');
      displayName = role.name;
    } else {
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
      where: {
        roomId,
        memberType: { in: [MemberType.PLATFORM_AI, MemberType.PRIVATE_AI, MemberType.AI_ROLE] },
      },
    });
    if (aiCount >= MAX_AI_PER_ROOM) {
      throw new BadRequestException(`每个房间最多加入 ${MAX_AI_PER_ROOM} 个 AI`);
    }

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

  /** 更新成员群聊级系统提示词 */
  async updateMember(userId: string, roomId: string, memberRecordId: string, dto: UpdateMemberDto) {
    await this.ensureOwned(userId, roomId);
    const member = await this.prisma.roomMember.findFirst({
      where: { id: memberRecordId, roomId },
    });
    if (!member) throw new NotFoundException('成员不存在');
    if (member.memberType === MemberType.USER) {
      throw new BadRequestException('不能修改房主的身份设置');
    }
    return this.prisma.roomMember.update({
      where: { id: memberRecordId },
      data: { systemPrompt: dto.systemPrompt ?? null },
    });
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

  /** 轮流发言：推进下标并持久化 */
  async advanceRoundRobin(roomId: string, memberCount: number): Promise<number> {
    const room = await this.prisma.chatRoom.findUniqueOrThrow({ where: { id: roomId } });
    const current = room.roundRobinIndex % Math.max(memberCount, 1);
    await this.prisma.chatRoom.update({
      where: { id: roomId },
      data: { roundRobinIndex: room.roundRobinIndex + 1 },
    });
    return current;
  }

  /** 房间归属校验：仅房主可访问，跨用户 404 */
  async ensureOwned(userId: string, roomId: string): Promise<ChatRoom> {
    const room = await this.prisma.chatRoom.findFirst({ where: { id: roomId, userId } });
    if (!room) throw new NotFoundException('聊天室不存在');
    return room;
  }
}

/** 供测试/前端使用的发言方式转换 */
export { applySpeechMode };

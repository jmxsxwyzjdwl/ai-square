import { Injectable, NotFoundException } from '@nestjs/common';
import { MemberType, Message } from '@prisma/client';
import { ChatMessage } from '../adapters/adapter.types';
import { estimateTokens } from '../common/token.util';
import { PrismaService } from '../prisma/prisma.service';

/** 每房间最多保留消息条数（MVP 固定值，超出删除最旧） */
const MAX_MESSAGES_PER_ROOM = 500;
/** 每次 AI 调用携带的历史消息条数 */
const CONTEXT_MESSAGE_COUNT = 20;
/** 上下文 token 上限（含 system prompt），超出从最早截断 */
const CONTEXT_TOKEN_LIMIT = 8192;

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async history(roomId: string, limit = 100): Promise<Message[]> {
    const messages = await this.prisma.message.findMany({
      where: { roomId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return messages.reverse();
  }

  /** 删除单条消息（仅限该房间） */
  async deleteMessage(roomId: string, messageId: string): Promise<{ ok: true }> {
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, roomId },
    });
    if (!message) throw new NotFoundException('消息不存在');
    await this.prisma.message.delete({ where: { id: messageId } });
    return { ok: true };
  }

  /** 清空房间全部聊天记录 */
  async clearHistory(roomId: string): Promise<{ ok: true; deleted: number }> {
    const result = await this.prisma.message.deleteMany({ where: { roomId } });
    return { ok: true, deleted: result.count };
  }

  /** 消息入库 + 超出 500 条自动清理最旧记录 */
  async append(data: {
    roomId: string;
    senderType: MemberType;
    senderId: string;
    senderName: string;
    content: string;
  }): Promise<Message> {
    const message = await this.prisma.message.create({ data });

    const total = await this.prisma.message.count({ where: { roomId: data.roomId } });
    if (total > MAX_MESSAGES_PER_ROOM) {
      const overflow = await this.prisma.message.findMany({
        where: { roomId: data.roomId },
        orderBy: { createdAt: 'asc' },
        take: total - MAX_MESSAGES_PER_ROOM,
        select: { id: true },
      });
      await this.prisma.message.deleteMany({
        where: { id: { in: overflow.map((m) => m.id) } },
      });
    }

    // 房间最近活跃时间（侧边栏排序用）
    await this.prisma.chatRoom.update({
      where: { id: data.roomId },
      data: { updatedAt: new Date() },
    });
    return message;
  }

  /**
   * 为目标 AI 组装上下文（平台模型与私有模型共用）：
   * - 固定 system prompt + 链式对话注入
   * - 最近 20 条历史；目标 AI 自己的发言 → assistant，其余（我 / 其他 AI）→ user（带名字前缀）
   * - 超出 8192 tokens 从最早一条开始丢弃
   */
  async buildContext(params: {
    roomId: string;
    targetAiName: string;
    targetMemberId: string;
    /** 链式对话：被引用 AI 的上一条回复，注入 system prompt */
    referencedReplies?: { aiName: string; content: string }[];
    /** 轮流发言：本轮前面 AI 已完成的回复，供后续 AI 参考并补充不同角度 */
    roundRobinPriorReplies?: { aiName: string; content: string }[];
    /** 专家群协调者提示 */
    extraSystemPrompt?: string;
    /** AI 角色自定义 System Prompt（优先于默认人设） */
    roleSystemPrompt?: string;
    /** AI 角色描述 */
    roleDescription?: string;
    /** 名人 Skill 上下文（summary + 匹配 sections） */
    roleSkillContext?: string;
    /** 群聊级系统提示词（叠加在角色全局 systemPrompt 之后，仅对本房间生效） */
    roomLevelSystemPrompt?: string;
  }): Promise<ChatMessage[]> {
    const {
      roomId,
      targetAiName,
      targetMemberId,
      referencedReplies,
      roundRobinPriorReplies,
      extraSystemPrompt,
      roleSystemPrompt,
      roleDescription,
      roleSkillContext,
      roomLevelSystemPrompt,
    } = params;

    let system = roleSystemPrompt?.trim()
      ? roleSystemPrompt.trim()
      : `你是 ${targetAiName}，正在与用户进行群聊。请直接回应，不要重复用户的问题。`;
    if (roleDescription?.trim()) {
      system += `\n\n【角色描述】${roleDescription.trim()}`;
    }
    if (roleSkillContext?.trim()) {
      system += `\n\n${roleSkillContext.trim()}`;
    }
    if (roomLevelSystemPrompt?.trim()) {
      system += `\n\n【本群身份】${roomLevelSystemPrompt.trim()}`;
    }
    if (extraSystemPrompt) {
      system += `\n\n【协作指引】${extraSystemPrompt}`;
    }
    for (const ref of referencedReplies ?? []) {
      system += `\n以下是 ${ref.aiName} 的上一条回复，请基于此回应：${ref.content}`;
    }
    if ((roundRobinPriorReplies ?? []).length > 0) {
      system += '\n\n【轮流发言】以下是本轮前面 AI 的发言，请阅读后给出你的补充、不同角度的解析或独立见解，不要简单重复：';
      for (const ref of roundRobinPriorReplies ?? []) {
        system += `\n\n${ref.aiName}：\n${ref.content}`;
      }
    }

    const recent = await this.prisma.message.findMany({
      where: { roomId },
      orderBy: { createdAt: 'desc' },
      take: CONTEXT_MESSAGE_COUNT,
    });
    recent.reverse();

    const history: ChatMessage[] = recent.map((m) => {
      const isSelf =
        m.senderType !== MemberType.USER && m.senderId === targetMemberId;
      if (isSelf) return { role: 'assistant', content: m.content };
      const prefix = m.senderType === MemberType.USER ? '我' : m.senderName;
      return { role: 'user', content: `[${prefix}]: ${m.content}` };
    });

    // token 截断：system 必保留，历史从最早开始丢
    let budget = CONTEXT_TOKEN_LIMIT - estimateTokens(system);
    const kept: ChatMessage[] = [];
    for (let i = history.length - 1; i >= 0; i--) {
      const cost = estimateTokens(history[i].content);
      if (budget - cost < 0) break;
      budget -= cost;
      kept.unshift(history[i]);
    }

    // 多数上游要求首条非 system 消息为 user 角色
    while (kept.length && kept[0].role === 'assistant') kept.shift();

    return [{ role: 'system', content: system }, ...kept];
  }

  /** 链式对话：取某 AI 在房间内的最近一条回复 */
  async lastReplyOf(roomId: string, memberId: string): Promise<Message | null> {
    return this.prisma.message.findFirst({
      where: { roomId, senderId: memberId, senderType: { not: MemberType.USER } },
      orderBy: { createdAt: 'desc' },
    });
  }
}

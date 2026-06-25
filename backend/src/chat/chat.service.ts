import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ChatRoom, MemberType, ModelTier, RoomMember, SpeechMode } from '@prisma/client';
import { AiStreamService } from '../adapters/ai-stream.service';
import { AdapterConfig } from '../adapters/adapter.types';
import { getExpertWorkflowTemplate } from '../config/group-product';
import { decryptSecret } from '../common/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { QuotaService } from '../quota/quota.service';
import { RedisService } from '../redis/redis.service';
import { SkillContextBuilder } from '../person-skills/skill-context.builder';
import { MessagesService } from '../rooms/messages.service';
import { MENTION_ALL_KEYWORD, RoomsService } from '../rooms/rooms.service';
import { SendChatDto } from './dto/chat.dto';

/** 单用户同时最多并行的 AI stream 路数 */
const MAX_PARALLEL_STREAMS = 3;
/** 全站单平台模型限流：60 req/min */
const PLATFORM_MODEL_RATE = { limit: 60, windowSec: 60 };
/** 私有模型代理限流：单用户 30 req/min */
const PRIVATE_PROXY_RATE = { limit: 30, windowSec: 60 };
/** 后端 SSE 最大片段长度，避免单次回传过大导致前端渲染卡顿 */
const SSE_CHUNK_SIZE = 24;

export type SseEmit = (event: string, data: unknown) => void;

interface AiTarget {
  member: RoomMember;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger('Chat');

  constructor(
    private readonly prisma: PrismaService,
    private readonly rooms: RoomsService,
    private readonly messages: MessagesService,
    private readonly quota: QuotaService,
    private readonly aiStream: AiStreamService,
    private readonly redis: RedisService,
    private readonly skillContextBuilder: SkillContextBuilder,
  ) {}

  /**
   * 发送消息主流程：
   * 解析 @ 目标 → 持久化用户消息 → 并行（上限 3 路）调用各 AI →
   * 单 SSE 连接内按 memberId 区分 event 流 → 成功扣费 / 失败取消不扣费。
   */
  async send(
    userId: string,
    roomId: string,
    dto: SendChatDto,
    emit: SseEmit,
    clientAbort: AbortSignal,
  ): Promise<void> {
    const room = await this.rooms.ensureOwned(userId, roomId);

    const members = await this.prisma.roomMember.findMany({
      where: { roomId },
      orderBy: { createdAt: 'asc' },
    });
    const aiMembers = members.filter((m) => m.memberType !== MemberType.USER);
    const me = members.find((m) => m.memberType === MemberType.USER);

    if (aiMembers.length === 0) {
      throw new BadRequestException('请先为群聊添加至少一个 AI 成员');
    }

    const targets = await this.resolveTargets(room, dto, aiMembers);
    if (targets.length === 0) {
      throw new BadRequestException('未能确定回复的 AI，请 @ 指定或调整发言方式');
    }

    const coordinatorPrompt = getExpertWorkflowTemplate(room.workflowTemplateId)?.coordinatorPrompt;

    // 链式对话：消息正文中被「提及但未 @」的其他 AI，取其上一条回复注入 system prompt
    const referenced = await this.resolveReferencedReplies(
      roomId,
      dto.content,
      aiMembers,
      targets,
    );

    // 用户消息先入库（AI 上下文需包含本条）
    const userMessage = await this.messages.append({
      roomId,
      senderType: MemberType.USER,
      senderId: userId,
      senderName: me?.displayName ?? '我',
      content: dto.content,
    });

    emit('meta', {
      userMessage,
      targets: targets.map((t) => ({
        memberId: t.member.id,
        name: t.member.displayName,
      })),
    });

    const sequential =
      room.speechMode === SpeechMode.ROUND_ROBIN && !dto.mentionAll;

    // 轮流发言不展示「深度思考」过程，只保留正文打字效果
    const scopedEmit: SseEmit = sequential
      ? (event, data) => {
          if (event !== 'ai_thinking_delta') emit(event, data);
        }
      : emit;

    if (sequential) {
      // 轮流发言：按顺序接力，前一位回复入库后再传给下一位，
      // 下一位会拿到包含前一位回复的完整上下文
      const priorInTurn: { aiName: string; content: string }[] = [];
      for (const target of targets) {
        if (clientAbort.aborted) break;
        const reply = await this.invokeAi(
          userId,
          roomId,
          target,
          referenced,
          coordinatorPrompt,
          scopedEmit,
          clientAbort,
          priorInTurn,
          dto.content,
        );
        if (reply) priorInTurn.push({ aiName: target.member.displayName, content: reply });
      }
    } else {
      // 全员圆桌 / 显式 @全部AI：并行调度（上限 3 路）
      await this.runWithConcurrency(
        targets.map((t) =>
          () => this.invokeAi(userId, roomId, t, referenced, coordinatorPrompt, scopedEmit, clientAbort, [], dto.content),
        ),
        MAX_PARALLEL_STREAMS,
      );
    }

    emit('done', { ok: true });
  }

  /**
   * 目标解析优先级：
   * 1. 显式 @全部AI / @指定成员
   * 2. 房间发言方式（智能点名 / 轮流 / 全员圆桌）
   */
  private async resolveTargets(
    room: ChatRoom,
    dto: SendChatDto,
    aiMembers: RoomMember[],
  ): Promise<AiTarget[]> {
    const explicit = this.resolveExplicitMentions(dto, aiMembers);
    if (explicit.length > 0) return explicit;

    const enabled = aiMembers.filter((m) => m.memberType !== MemberType.USER);
    if (enabled.length === 0) return [];

    switch (room.speechMode) {
      case SpeechMode.ALL:
        return enabled.map((member) => ({ member }));
      case SpeechMode.ROUND_ROBIN:
        return this.resolveRoundRobinTargets(room.id, enabled);
      case SpeechMode.SMART:
      default:
        return this.resolveSmartTargets(dto.content, enabled, room);
    }
  }

  /** 轮流发言：全员按固定顺序接力，起始成员每轮轮转 */
  private async resolveRoundRobinTargets(
    roomId: string,
    aiMembers: RoomMember[],
  ): Promise<AiTarget[]> {
    const start = await this.rooms.advanceRoundRobin(roomId, aiMembers.length);
    const ordered = [
      ...aiMembers.slice(start),
      ...aiMembers.slice(0, start),
    ];
    return ordered.map((member) => ({ member }));
  }

  /** 显式 @ 解析：@全部AI > 显式 mentions */
  private resolveExplicitMentions(dto: SendChatDto, aiMembers: RoomMember[]): AiTarget[] {
    if (dto.mentionAll || dto.mentions?.some((m) => m.trim() === MENTION_ALL_KEYWORD)) {
      return aiMembers.map((member) => ({ member }));
    }
    const wanted = new Set(
      (dto.mentions ?? []).map((m) => m.trim().toLowerCase()).filter(Boolean),
    );
    if (wanted.size === 0) return [];
    return aiMembers
      .filter((m) => wanted.has(m.displayName.trim().toLowerCase()))
      .map((member) => ({ member }));
  }

  /**
   * 智能点名：优先匹配消息中出现的成员名；若无匹配则轮转选 1 人。
   * 参考 BotGroup tag 调度，在 Web 版简化为名称匹配 + 轮转兜底。
   */
  private async resolveSmartTargets(
    content: string,
    aiMembers: RoomMember[],
    room: ChatRoom,
  ): Promise<AiTarget[]> {
    const lower = content.toLowerCase();
    const matched = aiMembers.filter((m) => lower.includes(m.displayName.toLowerCase()));
    if (matched.length > 0) {
      return matched.slice(0, 3).map((member) => ({ member }));
    }
    const index = await this.rooms.advanceRoundRobin(room.id, aiMembers.length);
    return [{ member: aiMembers[index] }];
  }

  /** 链式对话上下文：正文包含其他 AI 名称（非本次 @ 目标）时，注入其最近一条回复 */
  private async resolveReferencedReplies(
    roomId: string,
    content: string,
    aiMembers: RoomMember[],
    targets: AiTarget[],
  ): Promise<{ aiName: string; content: string }[]> {
    const targetIds = new Set(targets.map((t) => t.member.id));
    const lower = content.toLowerCase();
    const referenced: { aiName: string; content: string }[] = [];

    for (const member of aiMembers) {
      if (targetIds.has(member.id)) continue;
      if (!lower.includes(member.displayName.toLowerCase())) continue;
      const last = await this.messages.lastReplyOf(roomId, member.memberId);
      if (last) referenced.push({ aiName: member.displayName, content: last.content });
    }
    return referenced;
  }

  /** 调用单个 AI：限流 → 额度校验 → 日志 → 流式 → 结算；成功时返回全文供轮流发言接力 */
  private async invokeAi(
    userId: string,
    roomId: string,
    target: AiTarget,
    referenced: { aiName: string; content: string }[],
    coordinatorPrompt: string | undefined,
    emit: SseEmit,
    clientAbort: AbortSignal,
    roundRobinPriorReplies: { aiName: string; content: string }[],
    userMessageContent: string,
  ): Promise<string | null> {
    const { member } = target;
    const key = member.id; // 前端按 memberId 区分气泡

    if (clientAbort.aborted) return null;

    // 尽早通知前端，避免轮流发言时两位 AI 之间长时间无 UI 反馈
    emit('ai_start', { memberId: key, name: member.displayName });

    let requestId: string | null = null;
    let tier: ModelTier | null = null;
    let tracked = false;

    try {
      // ===== 1. 解析模型配置 =====
      let provider: AdapterConfig & { providerType: 'OPENAI_COMPATIBLE' | 'ANTHROPIC' | 'CUSTOM_TEMPLATE' };
      let platformModelId: string | undefined;
      let roleSystemPrompt: string | undefined;
      let roleDescription: string | undefined;
      let roleSkillContext: string | undefined;
      let usageModelType = member.memberType;

      if (member.memberType === MemberType.PLATFORM_AI) {
        const model = await this.prisma.platformModel.findUnique({
          where: { id: member.memberId },
        });
        if (!model) {
          emit('ai_error', {
            memberId: key,
            name: member.displayName,
            message: '该模型已不存在，请从房间移除后重新添加',
          });
          return null;
        }
        if (!model.enabled) {
          emit('ai_error', { memberId: key, name: member.displayName, message: '该模型已被平台禁用' });
          return null;
        }

        // 全站单模型限流 60 req/min
        const allowed = await this.redis.slidingWindowAllow(
          `rl:platform:${model.id}`,
          PLATFORM_MODEL_RATE.limit,
          PLATFORM_MODEL_RATE.windowSec,
        );
        if (!allowed) {
          emit('ai_error', { memberId: key, name: member.displayName, message: '该模型当前请求过多，请稍后再试' });
          return null;
        }

        // 额度校验 + in-flight 防并发超扣（403 额度不足）
        tier = model.tier;
        await this.quota.precheckAndTrack(userId, tier);
        tracked = true;

        platformModelId = model.id;
        provider = {
          providerType: model.provider,
          baseUrl: model.apiBaseUrl,
          apiKey: decryptSecret(model.encryptedApiKey),
          modelId: model.modelKey,
          headersTemplate: (model.headersTemplate as Record<string, string>) ?? null,
          bodyTemplate: (model.bodyTemplate as Record<string, unknown>) ?? null,
        };
      } else if (member.memberType === MemberType.AI_ROLE) {
        const role = await this.prisma.aiRole.findFirst({
          where: { id: member.memberId, userId, enabled: true },
          include: { provider: true, personSkill: true },
        });
        if (!role) {
          emit('ai_error', { memberId: key, name: member.displayName, message: 'AI 角色不存在或已停用' });
          return null;
        }
        const modelIds = Array.isArray(role.provider.modelIds)
          ? (role.provider.modelIds as string[])
          : [];
        if (!modelIds.includes(role.modelId)) {
          emit('ai_error', { memberId: key, name: member.displayName, message: '角色绑定的模型已不在供应商配置中' });
          return null;
        }
        const allowed = await this.redis.slidingWindowAllow(
          `rl:private:${userId}`,
          PRIVATE_PROXY_RATE.limit,
          PRIVATE_PROXY_RATE.windowSec,
        );
        if (!allowed) {
          emit('ai_error', { memberId: key, name: member.displayName, message: '私有模型调用过于频繁（30 次/分钟）' });
          return null;
        }
        roleSystemPrompt = role.systemPrompt || undefined;
        roleDescription = role.description || undefined;
        if (role.personSkill && role.personSkill.status === 'ACTIVE') {
          let triggerText = userMessageContent.trim();
          if (!triggerText) {
            const lastUser = await this.prisma.message.findFirst({
              where: { roomId, senderType: MemberType.USER },
              orderBy: { createdAt: 'desc' },
            });
            triggerText = lastUser?.content ?? '';
          }
          roleSkillContext = this.skillContextBuilder.build(role.personSkill, triggerText);
        }
        usageModelType = MemberType.PRIVATE_AI;
        provider = {
          providerType: 'OPENAI_COMPATIBLE',
          baseUrl: role.provider.apiBaseUrl,
          apiKey: decryptSecret(role.provider.encryptedApiKey),
          modelId: role.modelId,
        };
      } else {
        // 私有模型：仅本人可调用，全程免费
        const model = await this.prisma.privateModel.findFirst({
          where: { id: member.memberId, userId },
        });
        if (!model || !model.enabled) {
          emit('ai_error', { memberId: key, name: member.displayName, message: '私有模型不存在或已停用' });
          return null;
        }
        const allowed = await this.redis.slidingWindowAllow(
          `rl:private:${userId}`,
          PRIVATE_PROXY_RATE.limit,
          PRIVATE_PROXY_RATE.windowSec,
        );
        if (!allowed) {
          emit('ai_error', { memberId: key, name: member.displayName, message: '私有模型调用过于频繁（30 次/分钟）' });
          return null;
        }
        provider = {
          providerType: 'OPENAI_COMPATIBLE',
          baseUrl: model.baseUrl,
          apiKey: decryptSecret(model.encryptedApiKey),
          modelId: model.modelId,
        };
      }

      // ===== 2. 扣费状态机：请求开始，创建 UsageLog（deducted=false）=====
      requestId = await this.quota.beginUsage({
        userId,
        modelType: usageModelType,
        platformModelId,
        modelName: member.displayName,
        tier: tier ?? undefined,
      });

      // ===== 3. 组装上下文并流式调用 =====
      const context = await this.messages.buildContext({
        roomId,
        targetAiName: member.displayName,
        targetMemberId: member.memberId,
        referencedReplies: referenced,
        roundRobinPriorReplies,
        extraSystemPrompt: coordinatorPrompt,
        roleSystemPrompt,
        roleDescription,
        roleSkillContext,
      });

      const fullText = await this.aiStream.stream(
        provider.providerType,
        provider,
        context,
        { onDelta: (delta) => {
          const parts = this.chunkForSse(delta.text);
          if (delta.kind === 'thinking') {
            for (const part of parts) {
              emit('ai_thinking_delta', { memberId: key, text: part });
            }
          } else {
            for (const part of parts) {
              emit('ai_delta', { memberId: key, text: part });
            }
          }
        } },
        clientAbort,
      );

      // ===== 4. 成功结算：原子扣减 + 幂等，AI 回复入库 =====
      const deducted = await this.quota.settleSuccess(requestId, userId, tier);
      const aiMessage = await this.messages.append({
        roomId,
        senderType: member.memberType,
        senderId: member.memberId,
        senderName: member.displayName,
        content: fullText,
      });

      const quota = await this.prisma.quota.findUnique({ where: { userId } });
      emit('ai_done', {
        memberId: key,
        name: member.displayName,
        messageId: aiMessage.id,
        content: fullText,
        deducted,
        quota: quota
          ? { normalRemaining: quota.normalRemaining, advancedRemaining: quota.advancedRemaining }
          : null,
      });
      return fullText;
    } catch (e) {
      const err = e as Error;
      // 用户主动取消 / 上游报错：不扣费
      if (requestId) {
        await this.quota.settleFailure(
          requestId,
          err.name === 'AbortError' ? '用户主动取消' : err.message,
        );
      }
      if (err.name === 'AbortError') {
        emit('ai_cancelled', { memberId: key, name: member.displayName });
      } else {
        this.logger.warn(`AI 调用失败 [${member.displayName}]: ${err.message}`);
        emit('ai_error', { memberId: key, name: member.displayName, message: err.message });
      }
      return null;
    } finally {
      if (tracked && tier) await this.quota.releaseTrack(userId, tier);
    }
  }

  /** 简单并发池：最多 limit 个任务同时执行 */
  private async runWithConcurrency(
    tasks: (() => Promise<unknown>)[],
    limit: number,
  ): Promise<void> {
    const queue = [...tasks];
    const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
      while (queue.length > 0) {
        const task = queue.shift();
        if (task) await task();
      }
    });
    await Promise.all(workers);
  }

  /** 将上游较大文本块切成小段，保证前端按段渐进渲染 */
  private chunkForSse(text: string): string[] {
    if (!text) return [];
    const chunks: string[] = [];
    for (let i = 0; i < text.length; i += SSE_CHUNK_SIZE) {
      chunks.push(text.slice(i, i + SSE_CHUNK_SIZE));
    }
    return chunks;
  }
}

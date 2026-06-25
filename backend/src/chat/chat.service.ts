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
/** 游戏循环最大轮数（安全上限，防止 AI 无限循环） */
const MAX_GAME_ROUNDS = 15;
/** 游戏循环续接提示词：提醒裁判根据历史记录继续推进 */
const GAME_LOOP_CONTINUATION_PROMPT =
  '请根据以上所有对话记录继续推进游戏流程。' +
  '在你的回复中，请明确 @mention 需要行动的玩家名字来触发他们。' +
  '如果游戏已经结束（某一方获胜），请在回复开头明确说出「游戏结束」并宣布获胜方。';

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

    // ===== 导演模式：裁判先回复，再根据其回复中的 @提及 触发对应 AI =====
    if (room.directorMemberId) {
      const director = aiMembers.find((m) => m.id === room.directorMemberId);
      if (director) {
        await this.runDirectorMode(
          userId, roomId, room, director, aiMembers, dto, emit, clientAbort,
          userMessage, me?.displayName ?? '我', coordinatorPrompt,
        );
        emit('done', { ok: true });
        return;
      }
    }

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
        roomLevelSystemPrompt: member.systemPrompt ?? undefined,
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

  /**
   * 导演模式（游戏循环）：
   * 裁判先回复 → 解析 @提及 → 触发被点名 AI 行动 →
   * 自动再次调用裁判（此时 buildContext 已包含全部历史）→
   * 循环直至裁判宣布「游戏结束」或达到轮数上限。
   *
   * 游戏状态隐式存储于消息历史中，无需额外状态机。
   */
  private async runDirectorMode(
    userId: string,
    roomId: string,
    room: ChatRoom,
    director: RoomMember,
    aiMembers: RoomMember[],
    dto: SendChatDto,
    emit: SseEmit,
    clientAbort: AbortSignal,
    userMessage: { id: string; content: string; createdAt: Date; roomId: string; senderType: MemberType; senderId: string; senderName: string },
    userDisplayName: string,
    coordinatorPrompt: string | undefined,
  ): Promise<void> {
    // 构建玩家名单提示词，让裁判知道有哪些真实玩家可以 @mention
    const playerRoster = aiMembers
      .filter((m) => m.id !== director.id)
      .map((m) => m.displayName)
      .join('、');
    const rosterPrompt =
      `【参与本局游戏的玩家名单】${playerRoster}\n` +
      '请在你的回复中使用以上真实玩家名字来 @mention 他们，以触发对应玩家行动。不要编造其他名字。';

    // 第一轮需要 emit meta（创建用户消息气泡和裁判占位气泡）
    emit('meta', {
      userMessage,
      targets: [{ memberId: director.id, name: director.displayName }],
    });

    for (let round = 0; round < MAX_GAME_ROUNDS; round++) {
      if (clientAbort.aborted) break;

      // ===== Phase 1: 裁判回复 =====
      // 第 0 轮用原始 coordinatorPrompt + 玩家名单；后续轮次叠加续接提示词
      const judgeExtraPrompt = round === 0
        ? [coordinatorPrompt, rosterPrompt].filter(Boolean).join('\n\n') || undefined
        : [coordinatorPrompt, rosterPrompt, GAME_LOOP_CONTINUATION_PROMPT].filter(Boolean).join('\n\n') || undefined;

      const judgeReply = await this.invokeAi(
        userId, roomId, { member: director },
        [], judgeExtraPrompt, emit, clientAbort, [], dto.content,
      );
      if (!judgeReply || clientAbort.aborted) break;

      // 检测游戏结束标志
      if (judgeReply.includes('游戏结束') || judgeReply.includes('遊戲結束')) break;

      // ===== Phase 2: 解析裁判回复中 @提及的 AI，触发它们行动 =====
      const phase2Targets = this.parseMentionsFromText(judgeReply, aiMembers, director);
      if (phase2Targets.length === 0) {
        // 裁判未点名任何人（可能是过渡旁白），自动进入下一轮
        continue;
      }

      // 裁判的回复作为 referencedReply 注入，让被点名的 AI 知道裁判对它说了什么
      const directorReference = [{ aiName: director.displayName, content: judgeReply }];
      await this.runWithConcurrency(
        phase2Targets.map((t) =>
          () => this.invokeAi(
            userId, roomId, t, directorReference, coordinatorPrompt,
            emit, clientAbort, [], dto.content,
          ),
        ),
        MAX_PARALLEL_STREAMS,
      );
      // 本轮结束，进入下一轮：裁判将自动被再次调用，
      // buildContext 会从数据库取最近 20 条消息（含本轮所有 AI 回复），
      // 裁判据此判断游戏进度并决定下一步行动
    }
  }

  /** 从文本中解析 @提及 或名称匹配的 AI 成员（排除指定成员） */
  private parseMentionsFromText(
    text: string,
    aiMembers: RoomMember[],
    exclude: RoomMember,
  ): AiTarget[] {
    const lower = text.toLowerCase();
    const matched = aiMembers.filter(
      (m) => m.id !== exclude.id && lower.includes(m.displayName.toLowerCase()),
    );
    return matched.map((member) => ({ member }));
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

import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { MemberType, ModelTier } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

/**
 * 额度与扣费状态机（agent.md 第 11 章）：
 *
 * 请求开始 → 创建 UsageLog（deducted=false, request_id=uuid）+ Redis in-flight +1
 *          → AI stream
 *          → 成功结束 → 幂等标记 + 原子扣减 + UsageLog.deducted=true
 *          → 失败/取消 → UsageLog.success=false，不扣减
 *          → finally → in-flight -1
 */
@Injectable()
export class QuotaService {
  private readonly logger = new Logger('Quota');

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private inflightKey(userId: string, tier: ModelTier) {
    return `inflight:quota:${userId}:${tier}`;
  }

  /**
   * 调用前校验：剩余额度须 > 已在途请求数，防止并发超扣。
   * @throws ForbiddenException(403) 额度不足 → 前端弹窗引导升级套餐
   */
  async precheckAndTrack(userId: string, tier: ModelTier): Promise<void> {
    const quota = await this.prisma.quota.findUnique({ where: { userId } });
    const remaining =
      tier === ModelTier.ADVANCED
        ? (quota?.advancedRemaining ?? 0)
        : (quota?.normalRemaining ?? 0);

    const inflight = await this.redis.inflightIncr(this.inflightKey(userId, tier));
    // inflight 含本次：剩余额度必须 ≥ 当前在途数
    if (remaining < inflight) {
      await this.redis.inflightDecr(this.inflightKey(userId, tier));
      const tierName = tier === ModelTier.ADVANCED ? '高级' : '普通';
      throw new ForbiddenException(
        `本月${tierName}模型额度已用完，请升级套餐后继续使用`,
      );
    }
  }

  /** 在途请求结束（无论成败）必须释放 */
  async releaseTrack(userId: string, tier: ModelTier): Promise<void> {
    await this.redis.inflightDecr(this.inflightKey(userId, tier));
  }

  /** 请求开始：创建调用日志（deducted=false） */
  async beginUsage(params: {
    userId: string;
    modelType: MemberType;
    platformModelId?: string;
    modelName: string;
    tier?: ModelTier;
  }): Promise<string> {
    const requestId = randomUUID();
    await this.prisma.usageLog.create({
      data: {
        userId: params.userId,
        requestId,
        modelType: params.modelType,
        platformModelId: params.platformModelId ?? null,
        modelName: params.modelName,
        tier: params.tier ?? null,
      },
    });
    return requestId;
  }

  /**
   * stream 成功结束：扣减额度（仅平台模型）。
   * 幂等：同一 requestId 只扣一次；原子：UPDATE ... WHERE remaining > 0。
   * @returns 是否实际扣减
   */
  async settleSuccess(
    requestId: string,
    userId: string,
    tier: ModelTier | null,
  ): Promise<boolean> {
    // 私有模型：仅标记成功，deducted 恒为 false
    if (!tier) {
      await this.prisma.usageLog.update({
        where: { requestId },
        data: { success: true },
      });
      return false;
    }

    // Redis 幂等：重复回调直接忽略
    const first = await this.redis.markDeductedOnce(requestId);
    if (!first) return false;

    const column = tier === ModelTier.ADVANCED ? 'advanced_remaining' : 'normal_remaining';
    const affected = await this.prisma.$executeRawUnsafe(
      `UPDATE quotas SET ${column} = ${column} - 1, updated_at = NOW() WHERE user_id = $1 AND ${column} > 0`,
      userId,
    );

    if (affected === 0) {
      // 理论上 precheck + inflight 已防住；兜底记录但不阻断
      this.logger.warn(`扣减失败（额度已为 0）：user=${userId} request=${requestId}`);
      await this.prisma.usageLog.update({
        where: { requestId },
        data: { success: true, deducted: false, errorMsg: '额度不足，未扣减' },
      });
      return false;
    }

    await this.prisma.usageLog.update({
      where: { requestId },
      data: { success: true, deducted: true },
    });
    return true;
  }

  /** stream 失败 / 用户取消：不扣费，仅记录 */
  async settleFailure(requestId: string, errorMsg: string): Promise<void> {
    await this.prisma.usageLog
      .update({
        where: { requestId },
        data: { success: false, deducted: false, errorMsg: errorMsg.slice(0, 500) },
      })
      .catch(() => undefined);
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

/**
 * 定时任务：
 * 1. 每月 1 号 0 点：按用户当前生效套餐重置全员 Quota
 * 2. 每小时：订阅到期扫描 → 降级为免费版额度
 */
@Injectable()
export class TasksService {
  private readonly logger = new Logger('Tasks');

  constructor(private readonly prisma: PrismaService) {}

  /** 每月 1 号 00:00 重置所有用户当月剩余调用次数 */
  @Cron('0 0 0 1 * *')
  async monthlyQuotaReset() {
    this.logger.log('开始执行月度额度重置...');
    const freePlan = await this.prisma.plan.findUnique({ where: { code: 'free' } });
    if (!freePlan) return;

    const users = await this.prisma.user.findMany({
      select: {
        id: true,
        subscriptions: {
          where: { status: 'ACTIVE', expiresAt: { gt: new Date() } },
          orderBy: { expiresAt: 'desc' },
          take: 1,
          include: { plan: true },
        },
      },
    });

    const resetAt = this.nextMonthResetAt();
    for (const user of users) {
      const plan = user.subscriptions[0]?.plan ?? freePlan;
      await this.prisma.quota.upsert({
        where: { userId: user.id },
        update: {
          normalRemaining: plan.normalQuota,
          advancedRemaining: plan.advancedQuota,
          resetAt,
        },
        create: {
          userId: user.id,
          normalRemaining: plan.normalQuota,
          advancedRemaining: plan.advancedQuota,
          resetAt,
        },
      });
    }
    this.logger.log(`月度额度重置完成，共 ${users.length} 个用户`);
  }

  /** 每小时整点：到期订阅降级为免费版 */
  @Cron('0 0 * * * *')
  async expireSubscriptions() {
    const expired = await this.prisma.subscription.findMany({
      where: { status: 'ACTIVE', expiresAt: { lte: new Date() } },
      select: { id: true, userId: true },
    });
    if (expired.length === 0) return;

    const freePlan = await this.prisma.plan.findUnique({ where: { code: 'free' } });

    for (const sub of expired) {
      await this.prisma.$transaction([
        this.prisma.subscription.update({
          where: { id: sub.id },
          data: { status: 'EXPIRED' },
        }),
        // 降级后额度立即重置为免费版
        this.prisma.quota.upsert({
          where: { userId: sub.userId },
          update: {
            normalRemaining: freePlan?.normalQuota ?? 40,
            advancedRemaining: freePlan?.advancedQuota ?? 2,
          },
          create: {
            userId: sub.userId,
            normalRemaining: freePlan?.normalQuota ?? 40,
            advancedRemaining: freePlan?.advancedQuota ?? 2,
            resetAt: this.nextMonthResetAt(),
          },
        }),
      ]);
    }
    this.logger.log(`已降级 ${expired.length} 个到期订阅`);
  }

  private nextMonthResetAt(): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0);
  }
}

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BillingCycle, Plan } from '@prisma/client';
import Stripe from 'stripe';
import { PrismaService } from '../prisma/prisma.service';

/** stripe v22 CJS 类型：实例类型挂在默认导出的命名空间下 */
type StripeClient = Stripe.Stripe;

@Injectable()
export class BillingService {
  private readonly logger = new Logger('Billing');
  private readonly stripe: StripeClient | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');
    this.stripe = key ? new Stripe(key) : null;
  }

  get mockMode(): boolean {
    return this.config.get('MOCK_PAYMENT', 'true') === 'true';
  }

  /**
   * 发起订阅：
   * - MOCK_PAYMENT=true：直接模拟支付成功，立即开通
   * - 否则创建 Stripe Checkout Session，返回支付链接
   */
  async checkout(userId: string, planCode: string, cycle: BillingCycle) {
    const plan = await this.prisma.plan.findUnique({ where: { code: planCode } });
    if (!plan) throw new NotFoundException('套餐不存在');
    if (plan.code === 'free') throw new BadRequestException('免费版无需购买');

    if (this.mockMode) {
      await this.activate(userId, plan, cycle, `mock_${Date.now()}_${userId}`);
      return { mock: true, message: '模拟支付成功，套餐已开通' };
    }

    if (!this.stripe) {
      throw new BadRequestException('Stripe 未配置，请设置 STRIPE_SECRET_KEY 或开启 MOCK_PAYMENT');
    }

    const frontendUrl = this.config.get('FRONTEND_URL', 'http://localhost:3000');
    // 月付按月价；年付按「折后月价 × 12」一次性收取
    const unitAmount =
      cycle === BillingCycle.YEARLY ? plan.yearlyPriceCents * 12 : plan.monthlyPriceCents;

    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `AI Square ${plan.name}（${cycle === BillingCycle.YEARLY ? '年付' : '月付'}）`,
            },
            unit_amount: unitAmount,
          },
          quantity: 1,
        },
      ],
      metadata: { userId, planCode: plan.code, cycle },
      success_url: `${frontendUrl}/profile?pay=success`,
      cancel_url: `${frontendUrl}/profile?pay=cancel`,
    });

    return { mock: false, url: session.url };
  }

  /** Stripe Webhook：checkout.session.completed → 开通套餐（sessionId 幂等） */
  async handleWebhook(rawBody: Buffer, signature: string) {
    if (!this.stripe) throw new BadRequestException('Stripe 未配置');
    const secret = this.config.get<string>('STRIPE_WEBHOOK_SECRET', '');

    let event: ReturnType<StripeClient['webhooks']['constructEvent']>;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch (e) {
      throw new BadRequestException(`Webhook 签名校验失败: ${(e as Error).message}`);
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as {
        id: string;
        metadata?: Record<string, string> | null;
      };
      const { userId, planCode, cycle } = session.metadata ?? {};
      if (userId && planCode) {
        const plan = await this.prisma.plan.findUnique({ where: { code: planCode } });
        if (plan) {
          await this.activate(
            userId,
            plan,
            (cycle as BillingCycle) ?? BillingCycle.MONTHLY,
            session.id,
          );
        }
      }
    }
    return { received: true };
  }

  /**
   * 开通套餐（幂等：同一 sessionId 只生效一次）：
   * 旧 ACTIVE 订阅置为 CANCELED → 新建订阅 → Quota 立即重置为新套餐额度。
   */
  async activate(userId: string, plan: Plan, cycle: BillingCycle, sessionId: string) {
    const dup = await this.prisma.subscription.findUnique({
      where: { stripeSessionId: sessionId },
    });
    if (dup) {
      this.logger.log(`重复支付回调已忽略: ${sessionId}`);
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now);
    if (cycle === BillingCycle.YEARLY) {
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);
    } else {
      expiresAt.setMonth(expiresAt.getMonth() + 1);
    }

    await this.prisma.$transaction([
      this.prisma.subscription.updateMany({
        where: { userId, status: 'ACTIVE' },
        data: { status: 'CANCELED' },
      }),
      this.prisma.subscription.create({
        data: {
          userId,
          planId: plan.id,
          status: 'ACTIVE',
          billingCycle: cycle,
          expiresAt,
          stripeSessionId: sessionId,
        },
      }),
      // 付费成功立即生效：额度直接重置为新套餐满额
      this.prisma.quota.upsert({
        where: { userId },
        update: {
          normalRemaining: plan.normalQuota,
          advancedRemaining: plan.advancedQuota,
          resetAt: this.nextMonthResetAt(),
        },
        create: {
          userId,
          normalRemaining: plan.normalQuota,
          advancedRemaining: plan.advancedQuota,
          resetAt: this.nextMonthResetAt(),
        },
      }),
    ]);

    this.logger.log(`套餐开通成功: user=${userId} plan=${plan.code} cycle=${cycle}`);
  }

  private nextMonthResetAt(): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0);
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { PlatformModel, Prisma } from '@prisma/client';
import { decryptSecret, encryptSecret, maskSecret } from '../common/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePlatformModelDto,
  UpdatePlanDto,
  UpdatePlatformModelDto,
} from './dto/admin.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  // ===== 套餐配置 =====

  listPlans() {
    return this.prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async updatePlan(id: string, dto: UpdatePlanDto) {
    const plan = await this.prisma.plan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('套餐不存在');
    return this.prisma.plan.update({ where: { id }, data: dto });
  }

  // ===== 平台预设模型 =====

  private toModelView(model: PlatformModel) {
    let masked = '****';
    try {
      masked = maskSecret(decryptSecret(model.encryptedApiKey));
    } catch {
      // 忽略解密失败（主密钥更换场景）
    }
    const { encryptedApiKey: _omit, ...rest } = model;
    return { ...rest, maskedKey: masked };
  }

  async listModels() {
    const models = await this.prisma.platformModel.findMany({
      orderBy: [{ sortWeight: 'desc' }, { createdAt: 'asc' }],
    });
    return models.map((m) => this.toModelView(m));
  }

  async createModel(dto: CreatePlatformModelDto) {
    const model = await this.prisma.platformModel.create({
      data: {
        displayName: dto.displayName,
        modelKey: dto.modelKey,
        provider: dto.provider,
        tier: dto.tier,
        apiBaseUrl: dto.apiBaseUrl.replace(/\/+$/, ''),
        encryptedApiKey: encryptSecret(dto.apiKey),
        headersTemplate: (dto.headersTemplate ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        bodyTemplate: (dto.bodyTemplate ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        iconUrl: dto.iconUrl,
        sortWeight: dto.sortWeight ?? 0,
        enabled: dto.enabled ?? true,
      },
    });
    return this.toModelView(model);
  }

  async updateModel(id: string, dto: UpdatePlatformModelDto) {
    const exists = await this.prisma.platformModel.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException('模型不存在');

    const model = await this.prisma.platformModel.update({
      where: { id },
      data: {
        displayName: dto.displayName,
        modelKey: dto.modelKey,
        provider: dto.provider,
        tier: dto.tier,
        apiBaseUrl: dto.apiBaseUrl?.replace(/\/+$/, ''),
        iconUrl: dto.iconUrl,
        sortWeight: dto.sortWeight,
        enabled: dto.enabled,
        ...(dto.apiKey ? { encryptedApiKey: encryptSecret(dto.apiKey) } : {}),
        ...(dto.headersTemplate !== undefined
          ? { headersTemplate: dto.headersTemplate as Prisma.InputJsonValue }
          : {}),
        ...(dto.bodyTemplate !== undefined
          ? { bodyTemplate: dto.bodyTemplate as Prisma.InputJsonValue }
          : {}),
      },
    });

    // 展示名变更时同步已加入聊天室的成员快照，保证 @ 匹配仍有效
    if (dto.displayName && dto.displayName !== exists.displayName) {
      await this.prisma.roomMember.updateMany({
        where: { memberType: 'PLATFORM_AI', memberId: id },
        data: { displayName: dto.displayName },
      });
    }

    return this.toModelView(model);
  }

  async deleteModel(id: string) {
    const exists = await this.prisma.platformModel.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException('模型不存在');
    await this.prisma.platformModel.delete({ where: { id } });
    return { ok: true };
  }

  // ===== 用户列表 =====

  async listUsers(page = 1, pageSize = 20) {
    const skip = (page - 1) * pageSize;
    const [total, users] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.findMany({
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          nickname: true,
          role: true,
          createdAt: true,
          quota: {
            select: { normalRemaining: true, advancedRemaining: true, resetAt: true },
          },
          subscriptions: {
            where: { status: 'ACTIVE', expiresAt: { gt: new Date() } },
            orderBy: { expiresAt: 'desc' },
            take: 1,
            select: {
              billingCycle: true,
              expiresAt: true,
              plan: { select: { code: true, name: true } },
            },
          },
        },
      }),
    ]);

    return {
      total,
      page,
      pageSize,
      items: users.map((u) => ({
        ...u,
        currentPlan: u.subscriptions[0]?.plan ?? { code: 'free', name: '免费版' },
        planExpiresAt: u.subscriptions[0]?.expiresAt ?? null,
        subscriptions: undefined,
      })),
    };
  }

  // ===== 调用日志 =====

  async listUsageLogs(params: { page?: number; pageSize?: number; userId?: string }) {
    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 20;
    const where = params.userId ? { userId: params.userId } : {};

    const [total, items] = await Promise.all([
      this.prisma.usageLog.count({ where }),
      this.prisma.usageLog.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { email: true, nickname: true } } },
      }),
    ]);
    return { total, page, pageSize, items };
  }
}

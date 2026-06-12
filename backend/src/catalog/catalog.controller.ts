import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** 用户侧公开目录：平台预设模型列表（脱敏）、会员套餐列表 */
@Controller()
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}

  /** 平台预设模型（仅启用的，供加入聊天室；不含任何密钥信息） */
  @Get('platform-models')
  async platformModels() {
    return this.prisma.platformModel.findMany({
      where: { enabled: true },
      orderBy: [{ sortWeight: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        displayName: true,
        tier: true,
        iconUrl: true,
        provider: true,
      },
    });
  }

  /** 三档会员套餐（订阅弹窗用） */
  @Get('plans')
  async plans() {
    return this.prisma.plan.findMany({
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        monthlyPriceCents: true,
        yearlyPriceCents: true,
        yearlyDiscountPct: true,
        normalQuota: true,
        advancedQuota: true,
      },
    });
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ModelProvider } from '@prisma/client';
import { decryptSecret, encryptSecret, maskSecret } from '../common/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateModelProviderDto, UpdateModelProviderDto } from './dto/model-provider.dto';

@Injectable()
export class ModelProvidersService {
  constructor(private readonly prisma: PrismaService) {}

  private normalizeModelIds(ids: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const raw of ids) {
      const id = raw.trim();
      if (!id) continue;
      const key = id.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(id);
    }
    if (result.length === 0) throw new BadRequestException('至少添加一个模型');
    return result;
  }

  private toView(provider: ModelProvider) {
    let maskedKey = '****';
    try {
      maskedKey = maskSecret(decryptSecret(provider.encryptedApiKey));
    } catch {
      // 主密钥变更导致解密失败时仍可展示列表
    }
    const modelIds = Array.isArray(provider.modelIds)
      ? (provider.modelIds as string[])
      : [];
    return {
      id: provider.id,
      vendorName: provider.vendorName,
      apiBaseUrl: provider.apiBaseUrl,
      modelIds,
      maskedKey,
      createdAt: provider.createdAt,
      updatedAt: provider.updatedAt,
    };
  }

  async list(userId: string) {
    const items = await this.prisma.modelProvider.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return items.map((p) => this.toView(p));
  }

  async create(userId: string, dto: CreateModelProviderDto) {
    const modelIds = this.normalizeModelIds(dto.modelIds);
    const provider = await this.prisma.modelProvider.create({
      data: {
        userId,
        vendorName: dto.vendorName.trim(),
        apiBaseUrl: dto.apiBaseUrl.replace(/\/+$/, ''),
        encryptedApiKey: encryptSecret(dto.apiKey),
        modelIds,
      },
    });
    return this.toView(provider);
  }

  async update(userId: string, id: string, dto: UpdateModelProviderDto) {
    const existing = await this.ensureOwned(userId, id);
    const modelIds = dto.modelIds ? this.normalizeModelIds(dto.modelIds) : undefined;

    if (modelIds) {
      const roles = await this.prisma.aiRole.findMany({
        where: { providerId: id, userId },
        select: { modelId: true },
      });
      const invalid = roles.filter((r) => !modelIds.some((m) => m === r.modelId));
      if (invalid.length > 0) {
        throw new BadRequestException('无法移除已被 AI 角色使用的模型，请先修改相关角色');
      }
    }

    const provider = await this.prisma.modelProvider.update({
      where: { id },
      data: {
        vendorName: dto.vendorName?.trim(),
        apiBaseUrl: dto.apiBaseUrl?.replace(/\/+$/, ''),
        modelIds,
        ...(dto.apiKey ? { encryptedApiKey: encryptSecret(dto.apiKey) } : {}),
      },
    });
    return this.toView(provider);
  }

  async remove(userId: string, id: string) {
    await this.ensureOwned(userId, id);
    const roleCount = await this.prisma.aiRole.count({ where: { providerId: id, userId } });
    if (roleCount > 0) {
      throw new BadRequestException('该供应商下仍有 AI 角色，请先删除相关角色');
    }
    await this.prisma.modelProvider.delete({ where: { id } });
    return { ok: true };
  }

  async ensureOwned(userId: string, id: string): Promise<ModelProvider> {
    const provider = await this.prisma.modelProvider.findFirst({ where: { id, userId } });
    if (!provider) throw new NotFoundException('模型供应商不存在');
    return provider;
  }
}

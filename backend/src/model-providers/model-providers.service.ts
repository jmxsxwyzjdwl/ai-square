import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ModelProvider, Prisma } from '@prisma/client';
import { decryptSecret, encryptSecret, maskSecret } from '../common/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateModelProviderDto, TestConnectionDto, UpdateModelProviderDto } from './dto/model-provider.dto';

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
      description: provider.description,
      enabled: provider.enabled,
      temperature: provider.temperature,
      topP: provider.topP,
      topK: provider.topK,
      maxTokens: provider.maxTokens,
      frequencyPenalty: provider.frequencyPenalty,
      presencePenalty: provider.presencePenalty,
      customParams: provider.customParams,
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
        description: dto.description ?? '',
        enabled: dto.enabled ?? true,
        temperature: dto.temperature,
        topP: dto.topP,
        topK: dto.topK,
        maxTokens: dto.maxTokens,
        frequencyPenalty: dto.frequencyPenalty,
        presencePenalty: dto.presencePenalty,
        customParams: (dto.customParams ?? Prisma.JsonNull) as Prisma.InputJsonValue,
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
        description: dto.description,
        enabled: dto.enabled,
        temperature: dto.temperature,
        topP: dto.topP,
        topK: dto.topK,
        maxTokens: dto.maxTokens,
        frequencyPenalty: dto.frequencyPenalty,
        presencePenalty: dto.presencePenalty,
        customParams: dto.customParams as Prisma.InputJsonValue | undefined,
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

  /** 测试连接：用填写的 Key + Base URL + 模型 ID 发一次最小 Chat Completion */
  async testConnection(userId: string, _providerId: string, dto: TestConnectionDto) {
    const baseUrl = dto.apiBaseUrl.replace(/\/+$/, '');
    const url = new URL('/chat/completions', baseUrl).toString();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dto.apiKey}`,
        },
        body: JSON.stringify({
          model: dto.modelId,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 1,
        }),
        signal: controller.signal,
      });

      if (res.ok) {
        return { success: true, status: res.status, message: '连接成功' };
      }

      const errorBody = await res.text().catch(() => '');
      return {
        success: false,
        status: res.status,
        message: `HTTP ${res.status}: ${errorBody.slice(0, 300)}`,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '未知错误';
      return { success: false, status: 0, message };
    } finally {
      clearTimeout(timeout);
    }
  }
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrivateModel } from '@prisma/client';
import { decryptSecret, encryptSecret, maskSecret } from '../common/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePrivateModelDto, UpdatePrivateModelDto } from './dto/private-model.dto';

@Injectable()
export class PrivateModelsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 接口返回脱敏视图，永不返回明文 / 密文 Key */
  private toView(model: PrivateModel) {
    let masked = '****';
    try {
      masked = maskSecret(decryptSecret(model.encryptedApiKey));
    } catch {
      // 主密钥变更导致解密失败时仍可展示列表
    }
    return {
      id: model.id,
      nickname: model.nickname,
      baseUrl: model.baseUrl,
      modelId: model.modelId,
      maskedKey: masked,
      enabled: model.enabled,
      createdAt: model.createdAt,
    };
  }

  async list(userId: string) {
    const models = await this.prisma.privateModel.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return models.map((m) => this.toView(m));
  }

  async create(userId: string, dto: CreatePrivateModelDto) {
    const model = await this.prisma.privateModel.create({
      data: {
        userId,
        nickname: dto.nickname,
        baseUrl: dto.baseUrl.replace(/\/+$/, ''),
        encryptedApiKey: encryptSecret(dto.apiKey),
        modelId: dto.modelId,
        enabled: dto.enabled ?? true,
      },
    });
    return this.toView(model);
  }

  async update(userId: string, id: string, dto: UpdatePrivateModelDto) {
    await this.ensureOwned(userId, id);
    const model = await this.prisma.privateModel.update({
      where: { id },
      data: {
        nickname: dto.nickname,
        baseUrl: dto.baseUrl?.replace(/\/+$/, ''),
        modelId: dto.modelId,
        enabled: dto.enabled,
        ...(dto.apiKey ? { encryptedApiKey: encryptSecret(dto.apiKey) } : {}),
      },
    });
    return this.toView(model);
  }

  async remove(userId: string, id: string) {
    await this.ensureOwned(userId, id);
    await this.prisma.privateModel.delete({ where: { id } });
    return { ok: true };
  }

  /** 权限拦截：私有模型仅本人可见可改，跨用户一律 404 */
  async ensureOwned(userId: string, id: string): Promise<PrivateModel> {
    const model = await this.prisma.privateModel.findFirst({ where: { id, userId } });
    if (!model) throw new NotFoundException('私有模型不存在');
    return model;
  }
}

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AiRole, ModelProvider, PersonSkill, PersonSkillStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ModelProvidersService } from '../model-providers/model-providers.service';
import { PersonSkillSectionsDoc } from '../person-skills/person-skill.types';
import { CreateAiRoleDto, UpdateAiRoleDto, BindPersonSkillDto } from './dto/ai-role.dto';

type AiRoleWithRelations = AiRole & {
  provider: ModelProvider;
  personSkill?: PersonSkill | null;
};

@Injectable()
export class AiRolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providers: ModelProvidersService,
  ) {}

  private modelIdsOf(provider: ModelProvider): string[] {
    return Array.isArray(provider.modelIds) ? (provider.modelIds as string[]) : [];
  }

  private assertModelInProvider(provider: ModelProvider, modelId: string) {
    const ids = this.modelIdsOf(provider);
    if (!ids.includes(modelId)) {
      throw new BadRequestException('所选模型不在该供应商的配置中');
    }
  }

  private toView(role: AiRoleWithRelations) {
    const preview = role.personSkill
      ? {
          id: role.personSkill.id,
          subjectName: role.personSkill.subjectName,
          title: role.personSkill.title,
          summarySnippet: role.personSkill.summaryContent.slice(0, 120),
          sectionTitles: (role.personSkill.sectionsJson as unknown as PersonSkillSectionsDoc).sections.map(
            (s) => s.title,
          ),
          distilledAt: role.personSkill.distilledAt.toISOString(),
        }
      : null;

    return {
      id: role.id,
      name: role.name,
      avatar: role.avatar,
      description: role.description,
      providerId: role.providerId,
      providerName: role.provider.vendorName,
      modelId: role.modelId,
      systemPrompt: role.systemPrompt,
      enabled: role.enabled,
      personSkillId: role.personSkillId,
      personSkillPreview: preview,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    };
  }

  async list(userId: string) {
    const items = await this.prisma.aiRole.findMany({
      where: { userId },
      include: { provider: true, personSkill: true },
      orderBy: { createdAt: 'desc' },
    });
    return items.map((r) => this.toView(r));
  }

  async create(userId: string, dto: CreateAiRoleDto) {
    const provider = await this.providers.ensureOwned(userId, dto.providerId);
    this.assertModelInProvider(provider, dto.modelId);

    const dup = await this.prisma.aiRole.findFirst({
      where: { userId, name: { equals: dto.name.trim(), mode: 'insensitive' } },
    });
    if (dup) throw new ConflictException(`已存在同名角色「${dto.name.trim()}」`);

    const role = await this.prisma.aiRole.create({
      data: {
        userId,
        name: dto.name.trim(),
        avatar: dto.avatar?.trim() || '🤖',
        description: dto.description?.trim() ?? '',
        providerId: dto.providerId,
        modelId: dto.modelId,
        systemPrompt: dto.systemPrompt?.trim() ?? '',
        enabled: dto.enabled ?? true,
      },
      include: { provider: true, personSkill: true },
    });
    return this.toView(role);
  }

  async update(userId: string, id: string, dto: UpdateAiRoleDto) {
    const existing = await this.ensureOwned(userId, id);
    const providerId = dto.providerId ?? existing.providerId;
    const provider = await this.providers.ensureOwned(userId, providerId);
    const modelId = dto.modelId ?? existing.modelId;
    this.assertModelInProvider(provider, modelId);

    if (dto.name && dto.name.trim().toLowerCase() !== existing.name.toLowerCase()) {
      const dup = await this.prisma.aiRole.findFirst({
        where: {
          userId,
          id: { not: id },
          name: { equals: dto.name.trim(), mode: 'insensitive' },
        },
      });
      if (dup) throw new ConflictException(`已存在同名角色「${dto.name.trim()}」`);
    }

    const role = await this.prisma.aiRole.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        avatar: dto.avatar?.trim(),
        description: dto.description?.trim(),
        providerId,
        modelId,
        systemPrompt: dto.systemPrompt !== undefined ? dto.systemPrompt.trim() : undefined,
        enabled: dto.enabled,
      },
      include: { provider: true, personSkill: true },
    });
    return this.toView(role);
  }

  async remove(userId: string, id: string) {
    await this.ensureOwned(userId, id);
    const inRoom = await this.prisma.roomMember.count({
      where: { memberType: 'AI_ROLE', memberId: id },
    });
    if (inRoom > 0) {
      throw new BadRequestException('该角色已在群聊中使用，请先从房间移除');
    }
    await this.prisma.aiRole.delete({ where: { id } });
    return { ok: true };
  }

  async ensureOwned(userId: string, id: string): Promise<AiRoleWithRelations> {
    const role = await this.prisma.aiRole.findFirst({
      where: { id, userId },
      include: { provider: true, personSkill: true },
    });
    if (!role) throw new NotFoundException('AI 角色不存在');
    return role;
  }

  async bindPersonSkill(userId: string, roleId: string, dto: BindPersonSkillDto) {
    await this.ensureOwned(userId, roleId);

    if (dto.personSkillId === null || dto.personSkillId === undefined) {
      const role = await this.prisma.aiRole.update({
        where: { id: roleId },
        data: { personSkillId: null },
        include: { provider: true, personSkill: true },
      });
      return this.toView(role);
    }

    const skill = await this.prisma.personSkill.findFirst({
      where: {
        id: dto.personSkillId,
        userId,
        status: PersonSkillStatus.ACTIVE,
      },
    });
    if (!skill) throw new NotFoundException('Person Skill 不存在');

    const role = await this.prisma.aiRole.update({
      where: { id: roleId },
      data: { personSkillId: dto.personSkillId },
      include: { provider: true, personSkill: true },
    });
    return this.toView(role);
  }
}

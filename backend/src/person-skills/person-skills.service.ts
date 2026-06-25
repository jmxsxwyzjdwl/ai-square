import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PersonSkill, PersonSkillStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PersonSkillSectionsDoc } from './person-skill.types';

@Injectable()
export class PersonSkillsService {
  constructor(private readonly prisma: PrismaService) {}

  private toListItem(skill: PersonSkill) {
    const doc = skill.sectionsJson as unknown as PersonSkillSectionsDoc;
    return {
      id: skill.id,
      subjectName: skill.subjectName,
      title: skill.title,
      summarySnippet: skill.summaryContent.slice(0, 120),
      sectionTitles: doc.sections?.map((s) => s.title) ?? [],
      distilledAt: skill.distilledAt.toISOString(),
      status: skill.status,
    };
  }

  private toDetail(skill: PersonSkill, boundRoleCount: number, includeFull: boolean) {
    const doc = skill.sectionsJson as unknown as PersonSkillSectionsDoc;
    return {
      id: skill.id,
      subjectName: skill.subjectName,
      title: skill.title,
      summaryContent: skill.summaryContent,
      sections: doc.sections.map((s) => ({ id: s.id, title: s.title, content: s.content })),
      fullContent: includeFull ? skill.fullContent : undefined,
      metaJson: skill.metaJson,
      distilledAt: skill.distilledAt.toISOString(),
      boundRoleCount,
    };
  }

  async list(userId: string) {
    const items = await this.prisma.personSkill.findMany({
      where: { userId, status: PersonSkillStatus.ACTIVE },
      orderBy: { distilledAt: 'desc' },
    });
    return items.map((s) => this.toListItem(s));
  }

  async getOwned(userId: string, id: string, includeFull = false) {
    const skill = await this.prisma.personSkill.findFirst({
      where: { id, userId, status: PersonSkillStatus.ACTIVE },
    });
    if (!skill) throw new NotFoundException('Person Skill 不存在');
    const boundRoleCount = await this.prisma.aiRole.count({ where: { personSkillId: id, userId } });
    return this.toDetail(skill, boundRoleCount, includeFull);
  }

  async remove(userId: string, id: string) {
    await this.getOwned(userId, id);
    const boundRoleCount = await this.prisma.aiRole.count({ where: { personSkillId: id, userId } });
    if (boundRoleCount > 0) {
      throw new BadRequestException('仍有角色绑定，请先解绑');
    }
    await this.prisma.personSkill.delete({ where: { id } });
    return { ok: true as const };
  }

  async createFromDistill(data: {
    userId: string;
    subjectName: string;
    summaryContent: string;
    fullContent: string;
    sectionsJson: PersonSkillSectionsDoc;
    metaJson: Record<string, unknown>;
  }) {
    return this.prisma.personSkill.create({
      data: {
        userId: data.userId,
        subjectName: data.subjectName,
        title: data.subjectName,
        summaryContent: data.summaryContent,
        fullContent: data.fullContent,
        sectionsJson: data.sectionsJson as unknown as Prisma.InputJsonValue,
        metaJson: data.metaJson as Prisma.InputJsonValue,
        distilledAt: new Date(),
      },
    });
  }
}

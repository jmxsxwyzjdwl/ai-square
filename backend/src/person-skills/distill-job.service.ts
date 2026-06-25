import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { DistillJobStatus } from '@prisma/client';
import { AiRolesService } from '../ai-roles/ai-roles.service';
import { PrismaService } from '../prisma/prisma.service';
import { ModelProvidersService } from '../model-providers/model-providers.service';
import { DistillPersonSkillDto } from './dto/distill.dto';
import { DistillJobWorker } from './distill-job.worker';

@Injectable()
export class DistillJobService {
  private readonly logger = new Logger('DistillJobService');
  private processing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: AiRolesService,
    private readonly providers: ModelProvidersService,
    private readonly worker: DistillJobWorker,
    private readonly config: ConfigService,
  ) {}

  async create(userId: string, dto: DistillPersonSkillDto) {
    const subjectName = dto.subjectName.trim();
    if (!subjectName) throw new ConflictException('人物名称不能为空');

    const running = await this.prisma.personSkillDistillJob.count({
      where: { userId, status: DistillJobStatus.RUNNING },
    });
    if (running > 0) {
      throw new ConflictException('已有蒸馏任务进行中，请等待完成后再试');
    }

    if (dto.targetRoleId) {
      await this.roles.ensureOwned(userId, dto.targetRoleId);
    }

    const { providerId, modelId } = await this.resolveLlmConfig(userId, dto);

    const job = await this.prisma.personSkillDistillJob.create({
      data: {
        userId,
        subjectName,
        targetRoleId: dto.targetRoleId ?? null,
        optionsJson: {
          locale: dto.options?.locale ?? 'zh-CN',
          depth: dto.options?.depth ?? 'standard',
          providerId,
          modelId,
        },
      },
    });

    return { jobId: job.id, status: job.status, subjectName: job.subjectName };
  }

  async getJob(userId: string, jobId: string) {
    const job = await this.prisma.personSkillDistillJob.findFirst({
      where: { id: jobId, userId },
    });
    if (!job) throw new NotFoundException('蒸馏任务不存在');
    return {
      id: job.id,
      status: job.status,
      progress: job.progress,
      subjectName: job.subjectName,
      personSkillId: job.personSkillId,
      targetRoleId: job.targetRoleId,
      errorMessage: job.errorMessage,
      startedAt: job.startedAt?.toISOString() ?? null,
      finishedAt: job.finishedAt?.toISOString() ?? null,
      createdAt: job.createdAt.toISOString(),
    };
  }

  private async resolveLlmConfig(userId: string, dto: DistillPersonSkillDto) {
    if (dto.providerId && dto.modelId) {
      const provider = await this.providers.ensureOwned(userId, dto.providerId);
      const modelIds = Array.isArray(provider.modelIds) ? (provider.modelIds as string[]) : [];
      if (!modelIds.includes(dto.modelId)) {
        throw new ConflictException('所选模型不在该供应商的配置中');
      }
      return { providerId: dto.providerId, modelId: dto.modelId };
    }

    if (dto.targetRoleId) {
      const role = await this.roles.ensureOwned(userId, dto.targetRoleId);
      return { providerId: role.providerId, modelId: role.modelId };
    }

    const envProviderId = this.config.get<string>('PERSON_SKILL_DISTILL_PROVIDER_ID');
    const envModelId = this.config.get<string>('PERSON_SKILL_DISTILL_MODEL_ID');
    if (envProviderId && envModelId) {
      await this.providers.ensureOwned(userId, envProviderId);
      return { providerId: envProviderId, modelId: envModelId };
    }

    const first = await this.prisma.modelProvider.findFirst({
      where: { userId, enabled: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!first) throw new ConflictException('请先配置模型供应商');
    const modelIds = Array.isArray(first.modelIds) ? (first.modelIds as string[]) : [];
    if (modelIds.length === 0) throw new ConflictException('模型供应商未配置可用模型');
    return { providerId: first.id, modelId: modelIds[0] };
  }

  @Cron('*/5 * * * * *')
  async pollPendingJobs() {
    if (this.processing) return;
    this.processing = true;
    try {
      const job = await this.prisma.personSkillDistillJob.findFirst({
        where: { status: DistillJobStatus.PENDING },
        orderBy: { createdAt: 'asc' },
      });
      if (!job) return;
      await this.worker.run(job.id);
    } catch (e) {
      this.logger.warn(`蒸馏调度异常: ${(e as Error).message}`);
    } finally {
      this.processing = false;
    }
  }
}

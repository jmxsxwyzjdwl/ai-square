import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DistillJobStatus } from '@prisma/client';
import { estimateTokens } from '../common/token.util';
import { PrismaService } from '../prisma/prisma.service';
import { DistillLlmClient } from './distill-llm.client';
import { PersonSkillsService } from './person-skills.service';
import { parsePass2Response } from './person-skill.validation';
import { buildPass1Messages, buildPass2Messages } from './prompts/huashu-nvwa';

@Injectable()
export class DistillJobWorker {
  private readonly logger = new Logger('DistillJobWorker');

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: DistillLlmClient,
    private readonly skills: PersonSkillsService,
    private readonly config: ConfigService,
  ) {}

  async run(jobId: string) {
    const job = await this.prisma.personSkillDistillJob.findUnique({ where: { id: jobId } });
    if (!job || job.status !== DistillJobStatus.PENDING) return;

    const timeoutMs = Number(this.config.get('PERSON_SKILL_JOB_TIMEOUT_MS') ?? 300000);
    const options = (job.optionsJson ?? {}) as Record<string, string>;
    const providerId = options.providerId;
    const modelId = options.modelId;
    if (!providerId || !modelId) {
      await this.fail(jobId, '蒸馏 LLM 配置缺失');
      return;
    }

    const claimed = await this.prisma.personSkillDistillJob.updateMany({
      where: { id: jobId, status: DistillJobStatus.PENDING },
      data: { status: DistillJobStatus.RUNNING, startedAt: new Date(), progress: 10 },
    });
    if (claimed.count === 0) return;

    const abort = AbortSignal.timeout(timeoutMs);

    try {
      const pass1Messages = buildPass1Messages({
        subjectName: job.subjectName,
        locale: options.locale,
        depth: options.depth,
      });
      const fullContent = await this.llm.complete(job.userId, providerId, modelId, pass1Messages);
      if (abort.aborted) throw new Error('蒸馏任务超时');
      if (!fullContent || fullContent.length < 100) {
        throw new Error('Pass-1 产出过短');
      }

      await this.prisma.personSkillDistillJob.update({
        where: { id: jobId },
        data: { progress: 50 },
      });

      let summary: string;
      let sectionsDoc;
      try {
        const pass2Text = await this.llm.complete(
          job.userId,
          providerId,
          modelId,
          buildPass2Messages(fullContent),
        );
        ({ summary, sectionsDoc } = parsePass2Response(pass2Text));
      } catch (firstErr) {
        this.logger.warn(`Pass-2 首次解析失败，重试: ${(firstErr as Error).message}`);
        const retryText = await this.llm.complete(
          job.userId,
          providerId,
          modelId,
          buildPass2Messages(fullContent),
        );
        ({ summary, sectionsDoc } = parsePass2Response(retryText));
      }

      if (abort.aborted) throw new Error('蒸馏任务超时');

      await this.prisma.personSkillDistillJob.update({
        where: { id: jobId },
        data: { progress: 80 },
      });

      const skill = await this.skills.createFromDistill({
        userId: job.userId,
        subjectName: job.subjectName,
        summaryContent: summary,
        fullContent,
        sectionsJson: sectionsDoc,
        metaJson: {
          pipeline: 'huashu-nvwa',
          pipelineVersion: '1.0',
          modelUsed: modelId,
          providerId,
          locale: options.locale ?? 'zh-CN',
          estimatedTokens: {
            summary: estimateTokens(summary),
            full: estimateTokens(fullContent),
            sections: estimateTokens(JSON.stringify(sectionsDoc)),
          },
          disclaimer: 'AI 扮演，非本人发言',
        },
      });

      await this.prisma.personSkillDistillJob.update({
        where: { id: jobId },
        data: {
          status: DistillJobStatus.DONE,
          progress: 100,
          personSkillId: skill.id,
          finishedAt: new Date(),
        },
      });

      if (job.targetRoleId) {
        await this.prisma.aiRole.updateMany({
          where: { id: job.targetRoleId, userId: job.userId },
          data: { personSkillId: skill.id },
        });
      }
    } catch (e) {
      await this.fail(jobId, (e as Error).message || '蒸馏失败');
    }
  }

  private async fail(jobId: string, message: string) {
    await this.prisma.personSkillDistillJob.update({
      where: { id: jobId },
      data: {
        status: DistillJobStatus.FAILED,
        errorMessage: message.slice(0, 2000),
        finishedAt: new Date(),
      },
    });
  }
}

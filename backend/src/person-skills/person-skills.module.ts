import { Module } from '@nestjs/common';
import { AiRolesModule } from '../ai-roles/ai-roles.module';
import { ModelProvidersModule } from '../model-providers/model-providers.module';
import { DistillJobService } from './distill-job.service';
import { DistillJobWorker } from './distill-job.worker';
import { DistillLlmClient } from './distill-llm.client';
import { PersonSkillsController } from './person-skills.controller';
import { PersonSkillsService } from './person-skills.service';
import { SkillContextBuilder } from './skill-context.builder';

@Module({
  imports: [ModelProvidersModule, AiRolesModule],
  controllers: [PersonSkillsController],
  providers: [
    PersonSkillsService,
    DistillJobService,
    DistillJobWorker,
    DistillLlmClient,
    SkillContextBuilder,
  ],
  exports: [PersonSkillsService, SkillContextBuilder],
})
export class PersonSkillsModule {}

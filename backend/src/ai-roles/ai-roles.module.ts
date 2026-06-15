import { Module } from '@nestjs/common';
import { ModelProvidersModule } from '../model-providers/model-providers.module';
import { AiRolesController } from './ai-roles.controller';
import { AiRolesService } from './ai-roles.service';

@Module({
  imports: [ModelProvidersModule],
  controllers: [AiRolesController],
  providers: [AiRolesService],
  exports: [AiRolesService],
})
export class AiRolesModule {}

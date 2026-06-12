import { Module } from '@nestjs/common';
import { PrivateModelsController } from './private-models.controller';
import { PrivateModelsService } from './private-models.service';
import { PrivateProxyController } from './private-proxy.controller';

@Module({
  controllers: [PrivateModelsController, PrivateProxyController],
  providers: [PrivateModelsService],
  exports: [PrivateModelsService],
})
export class PrivateModelsModule {}

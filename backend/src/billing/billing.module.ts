import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { TasksService } from './tasks.service';

@Module({
  controllers: [BillingController],
  providers: [BillingService, TasksService],
})
export class BillingModule {}

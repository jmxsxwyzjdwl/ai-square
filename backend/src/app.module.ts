import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AdaptersModule } from './adapters/adapters.module';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { CatalogController } from './catalog/catalog.controller';
import { ChatModule } from './chat/chat.module';
import { GlobalExceptionFilter } from './common/http-exception.filter';
import { TransformInterceptor } from './common/transform.interceptor';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { ModelProvidersModule } from './model-providers/model-providers.module';
import { AiRolesModule } from './ai-roles/ai-roles.module';
import { PersonSkillsModule } from './person-skills/person-skills.module';
import { PrivateModelsModule } from './private-models/private-models.module';
import { QuotaModule } from './quota/quota.module';
import { RedisModule } from './redis/redis.module';
import { RoomsModule } from './rooms/rooms.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    RedisModule,
    AdaptersModule,
    QuotaModule,
    AuthModule,
    PrivateModelsModule,
    ModelProvidersModule,
    AiRolesModule,
    PersonSkillsModule,
    RoomsModule,
    ChatModule,
    AdminModule,
    BillingModule,
  ],
  controllers: [HealthController, CatalogController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule {}

import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { Public } from '../auth/jwt-auth.guard';

@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check() {
    const result = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: 'down',
      redis: 'down',
    };

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      result.database = 'up';
    } catch {
      result.status = 'degraded';
    }

    try {
      await this.redis.ping();
      result.redis = 'up';
    } catch {
      result.status = 'degraded';
    }

    return result;
  }
}

import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { MemoryRedisStore } from './memory-redis.store';

type RedisBackend = MemoryRedisStore | Redis;

/** Redis 客户端封装：限流、扣费幂等、in-flight 并发追踪；开发可用 memory://local */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger('Redis');
  private readonly memory: MemoryRedisStore | null;
  private readonly client: Redis | null;

  constructor(config: ConfigService) {
    const url = config.get<string>('REDIS_URL', 'redis://localhost:6379');
    if (url.startsWith('memory://')) {
      this.memory = new MemoryRedisStore();
      this.client = null;
      this.logger.warn('使用内存 Redis（memory://），仅限本地开发，重启后限流计数清零');
    } else {
      this.memory = null;
      this.client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 2 });
    }
  }

  onModuleDestroy() {
    this.memory?.disconnect();
    this.client?.disconnect();
  }

  async ping(): Promise<string> {
    if (this.memory) return this.memory.ping();
    return this.client!.ping();
  }

  async slidingWindowAllow(key: string, limit: number, windowSec: number): Promise<boolean> {
    if (this.memory) return this.memory.slidingWindowAllow(key, limit, windowSec);

    const now = Date.now();
    const windowStart = now - windowSec * 1000;
    const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;

    const results = await this.client!.multi()
      .zremrangebyscore(key, 0, windowStart)
      .zadd(key, now, member)
      .zcard(key)
      .expire(key, windowSec + 1)
      .exec();

    const count = Number(results?.[2]?.[1] ?? 0);
    if (count > limit) {
      await this.client!.zrem(key, member);
      return false;
    }
    return true;
  }

  async markDeductedOnce(requestId: string): Promise<boolean> {
    if (this.memory) return this.memory.markDeductedOnce(requestId);
    const ok = await this.client!.set(`deducted:${requestId}`, '1', 'EX', 3600, 'NX');
    return ok === 'OK';
  }

  async inflightIncr(key: string, ttlSec = 180): Promise<number> {
    if (this.memory) return this.memory.inflightIncr(key, ttlSec);
    const results = await this.client!.multi().incr(key).expire(key, ttlSec).exec();
    return Number(results?.[0]?.[1] ?? 0);
  }

  async inflightDecr(key: string): Promise<void> {
    if (this.memory) return this.memory.inflightDecr(key);
    const val = await this.client!.decr(key);
    if (val < 0) await this.client!.del(key);
  }
}

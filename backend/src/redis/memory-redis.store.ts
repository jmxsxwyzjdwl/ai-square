/**
 * 开发环境内存版 Redis 替代实现（REDIS_URL=memory://local）。
 * 限流 / 幂等 / in-flight 逻辑与真实 Redis 一致，但进程重启后数据清零。
 * 生产环境请使用真实 Redis。
 */
export class MemoryRedisStore {
  private zsets = new Map<string, Map<string, number>>();
  private strings = new Map<string, { value: string; expireAt?: number }>();
  private counters = new Map<string, { value: number; expireAt?: number }>();

  async ping(): Promise<string> {
    return 'PONG';
  }

  disconnect(): void {
    this.zsets.clear();
    this.strings.clear();
    this.counters.clear();
  }

  async slidingWindowAllow(key: string, limit: number, windowSec: number): Promise<boolean> {
    const now = Date.now();
    const windowStart = now - windowSec * 1000;
    const zset = this.zsets.get(key) ?? new Map<string, number>();

    for (const [member, score] of zset) {
      if (score <= windowStart) zset.delete(member);
    }

    const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
    zset.set(member, now);
    this.zsets.set(key, zset);

    if (zset.size > limit) {
      zset.delete(member);
      return false;
    }
    return true;
  }

  async markDeductedOnce(requestId: string): Promise<boolean> {
    const key = `deducted:${requestId}`;
    this.cleanupExpired();
    if (this.strings.has(key)) return false;
    this.strings.set(key, { value: '1', expireAt: Date.now() + 3600_000 });
    return true;
  }

  async inflightIncr(key: string, ttlSec = 180): Promise<number> {
    this.cleanupExpired();
    const cur = this.counters.get(key);
    const next = (cur?.value ?? 0) + 1;
    this.counters.set(key, { value: next, expireAt: Date.now() + ttlSec * 1000 });
    return next;
  }

  async inflightDecr(key: string): Promise<void> {
    this.cleanupExpired();
    const cur = this.counters.get(key);
    if (!cur) return;
    const next = cur.value - 1;
    if (next <= 0) this.counters.delete(key);
    else this.counters.set(key, { ...cur, value: next });
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [k, v] of this.strings) {
      if (v.expireAt && v.expireAt <= now) this.strings.delete(k);
    }
    for (const [k, v] of this.counters) {
      if (v.expireAt && v.expireAt <= now) this.counters.delete(k);
    }
  }
}

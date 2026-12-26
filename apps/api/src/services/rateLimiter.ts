export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class SlidingWindowRateLimiter {
  private readonly timestampsByKey = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number = 5,
    private readonly windowMs: number = 10_000,
    private readonly now: () => number = () => Date.now()
  ) {}

  consume(key: string): RateLimitResult {
    const currentTime = this.now();
    const cutoff = currentTime - this.windowMs;
    const history = (this.timestampsByKey.get(key) ?? []).filter((ts) => ts > cutoff);

    if (history.length >= this.maxRequests) {
      const oldest = history[0] ?? currentTime;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - currentTime);
      this.timestampsByKey.set(key, history);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    history.push(currentTime);
    this.timestampsByKey.set(key, history);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - history.length),
      retryAfterSec: 0,
    };
  }

  reset(key?: string): void {
    if (key) {
      this.timestampsByKey.delete(key);
    } else {
      this.timestampsByKey.clear();
    }
  }
}

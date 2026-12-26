import crypto from "node:crypto";
import { Redis } from "ioredis";

const RENEW_SCRIPT = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("PEXPIRE", KEYS[1], ARGV[2])
  else
    return 0
  end
`;

const RELEASE_SCRIPT = `
  if redis.call("GET", KEYS[1]) == ARGV[1] then
    return redis.call("DEL", KEYS[1])
  else
    return 0
  end
`;

export interface LeaderCallbacks {
  onAcquire: () => void;
  onLose: () => void;
}

/**
 * Distributed lease-based leader election using Redis SET NX PX + Lua renew/release.
 * Ensures only ONE API instance runs the match simulator at a time.
 */
export class RedisLeaderElection {
  readonly instanceId: string;
  private readonly redis: Redis;
  private timer: NodeJS.Timeout | null = null;
  private holding = false;

  constructor(
    redisUrl: string,
    private readonly lockKey = "krikbuzz:leader:simulator",
    private readonly ttlMs = 10_000,
    private readonly renewIntervalMs = 3_000,
    instanceId?: string
  ) {
    this.instanceId = instanceId ?? `${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
    this.redis = new Redis(redisUrl, { maxRetriesPerRequest: 2 });
  }

  get isLeader(): boolean {
    return this.holding;
  }

  start(callbacks: LeaderCallbacks): void {
    const attempt = async () => {
      try {
        if (!this.holding) {
          const ok = await this.redis.set(this.lockKey, this.instanceId, "PX", this.ttlMs, "NX");
          if (ok === "OK") {
            this.holding = true;
            callbacks.onAcquire();
          }
        } else {
          const renewed = await this.redis.eval(
            RENEW_SCRIPT,
            1,
            this.lockKey,
            this.instanceId,
            String(this.ttlMs)
          );
          if (Number(renewed) !== 1) {
            this.holding = false;
            callbacks.onLose();
          }
        }
      } catch (err) {
        if (this.holding) {
          this.holding = false;
          callbacks.onLose();
        }
        console.error("Leader election check failed:", err);
      }
    };

    void attempt();
    this.timer = setInterval(() => void attempt(), this.renewIntervalMs);
    this.timer.unref?.();
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.holding) {
      try {
        await this.redis.eval(RELEASE_SCRIPT, 1, this.lockKey, this.instanceId);
      } catch {
        // Lease will expire automatically after ttlMs.
      }
      this.holding = false;
    }
    await this.redis.quit().catch(() => undefined);
  }
}

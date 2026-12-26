import { Redis } from "ioredis";
import type { WsServerMessage } from "@krikbuzz/shared";
import type { MatchEventHandler, RealtimeBus } from "./realtimeBus.js";

/**
 * Redis pub/sub implementation of RealtimeBus for running 2+ API instances.
 * Uses dedicated publisher and subscriber connections as required by Redis.
 */
export class RedisRealtimeBus implements RealtimeBus {
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly localHandlers = new Map<string, Set<MatchEventHandler>>();

  constructor(redisUrl: string, private readonly channelPrefix = "krikbuzz:match:") {
    this.pub = new Redis(redisUrl, { maxRetriesPerRequest: 3 });
    this.sub = new Redis(redisUrl, { maxRetriesPerRequest: 3 });

    this.sub.on("message", (channel, raw) => {
      if (!channel.startsWith(this.channelPrefix)) return;
      const matchId = channel.slice(this.channelPrefix.length);
      const handlers = this.localHandlers.get(matchId);
      if (!handlers || handlers.size === 0) return;

      let parsed: WsServerMessage;
      try {
        parsed = JSON.parse(raw) as WsServerMessage;
      } catch {
        return;
      }
      for (const handler of handlers) {
        handler(parsed);
      }
    });
  }

  private channelFor(matchId: string): string {
    return `${this.channelPrefix}${matchId}`;
  }

  async publish(matchId: string, message: WsServerMessage): Promise<void> {
    await this.pub.publish(this.channelFor(matchId), JSON.stringify(message));
  }

  async subscribe(matchId: string, handler: MatchEventHandler): Promise<() => Promise<void>> {
    let handlers = this.localHandlers.get(matchId);
    const isFirst = !handlers;
    if (!handlers) {
      handlers = new Set();
      this.localHandlers.set(matchId, handlers);
    }
    handlers.add(handler);

    if (isFirst) {
      await this.sub.subscribe(this.channelFor(matchId));
    }

    return async () => {
      const current = this.localHandlers.get(matchId);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        this.localHandlers.delete(matchId);
        await this.sub.unsubscribe(this.channelFor(matchId));
      }
    };
  }

  async close(): Promise<void> {
    this.localHandlers.clear();
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}

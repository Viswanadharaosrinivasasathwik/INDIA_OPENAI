import type { WsServerMessage } from "@krikbuzz/shared";

export type MatchEventHandler = (message: WsServerMessage) => void;

export interface RealtimeBus {
  publish(matchId: string, message: WsServerMessage): Promise<void>;
  subscribe(matchId: string, handler: MatchEventHandler): Promise<() => Promise<void>>;
  close(): Promise<void>;
}

/**
 * Single-instance in-memory event bus.
 * Swapped for RedisRealtimeBus when REDIS_URL is configured (multi-instance mode).
 */
export class InMemoryRealtimeBus implements RealtimeBus {
  private readonly rooms = new Map<string, Set<MatchEventHandler>>();

  async publish(matchId: string, message: WsServerMessage): Promise<void> {
    const handlers = this.rooms.get(matchId);
    if (!handlers || handlers.size === 0) {
      return;
    }
    for (const handler of handlers) {
      handler(message);
    }
  }

  async subscribe(matchId: string, handler: MatchEventHandler): Promise<() => Promise<void>> {
    let handlers = this.rooms.get(matchId);
    if (!handlers) {
      handlers = new Set();
      this.rooms.set(matchId, handlers);
    }
    handlers.add(handler);

    return async () => {
      const current = this.rooms.get(matchId);
      if (!current) {
        return;
      }
      current.delete(handler);
      if (current.size === 0) {
        this.rooms.delete(matchId);
      }
    };
  }

  async close(): Promise<void> {
    this.rooms.clear();
  }
}

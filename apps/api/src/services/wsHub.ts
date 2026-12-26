import type http from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import {
  computeMatchScore,
  type BallDTO,
  type MatchScoreDTO,
  type WsBallMessage,
  type WsReadyMessage,
  type WsServerMessage,
} from "@krikbuzz/shared";
import type { MatchRepository } from "../repositories/matchRepo.js";
import { InMemoryRealtimeBus, type RealtimeBus } from "./realtimeBus.js";

interface ClientState {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  lastSentSeq: number;
  buffer: WsServerMessage[];
  unsubscribe?: () => Promise<void>;
}

export interface WsHubOptions {
  server: http.Server;
  matchRepo: MatchRepository;
  bus?: RealtimeBus;
  path?: string;
}

export interface WsHubStats {
  totalClients: number;
  clientsByMatch: Record<string, number>;
  avgDeliveryLatencyMs: number;
  maxDeliveryLatencyMs: number;
}

export class MatchWebSocketHub {
  private readonly wss: WebSocketServer;
  private readonly matchRepo: MatchRepository;
  private readonly bus: RealtimeBus;
  private readonly clients = new Set<ClientState>();
  private readonly matchClients = new Map<string, Set<ClientState>>();
  private readonly subscribedMatches = new Map<string, () => Promise<void>>();
  private readonly latencySamples: number[] = [];

  constructor({ server, matchRepo, bus, path = "/ws" }: WsHubOptions) {
    this.matchRepo = matchRepo;
    this.bus = bus ?? new InMemoryRealtimeBus();
    this.wss = new WebSocketServer({ server, path });

    this.wss.on("connection", (ws, req) => {
      void this.handleConnection(ws, req);
    });
  }

  getBus(): RealtimeBus {
    return this.bus;
  }

  recordLatency(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.latencySamples.push(ms);
    if (this.latencySamples.length > 500) {
      this.latencySamples.shift();
    }
  }

  getStats(): WsHubStats {
    const clientsByMatch: Record<string, number> = {};
    for (const [matchId, set] of this.matchClients.entries()) {
      clientsByMatch[matchId] = set.size;
    }

    let avg = 0;
    let max = 0;
    if (this.latencySamples.length > 0) {
      const sum = this.latencySamples.reduce((a, b) => a + b, 0);
      avg = Number((sum / this.latencySamples.length).toFixed(2));
      max = Number(Math.max(...this.latencySamples).toFixed(2));
    }

    return {
      totalClients: this.clients.size,
      clientsByMatch,
      avgDeliveryLatencyMs: avg,
      maxDeliveryLatencyMs: max,
    };
  }

  async publishBall(ball: BallDTO, score?: MatchScoreDTO): Promise<void> {
    const sentAt = Date.now();
    const message: WsBallMessage = {
      type: "ball",
      matchId: ball.matchId,
      seq: ball.seq,
      ball,
      score,
      sentAt,
    };
    await this.bus.publish(ball.matchId, message);
    const createdMs = Date.parse(ball.createdAt);
    if (Number.isFinite(createdMs)) {
      this.recordLatency(Math.max(0, sentAt - createdMs));
    }
  }

  async publishEvent(matchId: string, message: WsServerMessage): Promise<void> {
    await this.bus.publish(matchId, message);
  }

  private async ensureMatchSubscription(matchId: string): Promise<void> {
    if (this.subscribedMatches.has(matchId)) {
      return;
    }
    const unsub = await this.bus.subscribe(matchId, (message) => {
      this.dispatchToLocalClients(matchId, message);
    });
    this.subscribedMatches.set(matchId, unsub);
  }

  private async cleanupMatchSubscriptionIfEmpty(matchId: string): Promise<void> {
    const set = this.matchClients.get(matchId);
    if (set && set.size > 0) {
      return;
    }
    this.matchClients.delete(matchId);
    const unsub = this.subscribedMatches.get(matchId);
    if (unsub) {
      this.subscribedMatches.delete(matchId);
      await unsub();
    }
  }

  private dispatchToLocalClients(matchId: string, message: WsServerMessage): void {
    const set = this.matchClients.get(matchId);
    if (!set || set.size === 0) {
      return;
    }
    for (const client of set) {
      if (client.ws.readyState !== WebSocket.OPEN && client.ws.readyState !== WebSocket.CONNECTING) {
        continue;
      }
      if (client.replaying) {
        client.buffer.push(message);
        continue;
      }
      this.sendMessage(client, message);
    }
  }

  private sendRaw(ws: WebSocket, payload: WsServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private sendMessage(client: ClientState, message: WsServerMessage): void {
    if (message.type === "ball") {
      // Strictly ascending, zero-duplicate guarantee.
      if (message.seq <= client.lastSentSeq) {
        return;
      }
      client.lastSentSeq = message.seq;
    }
    this.sendRaw(client.ws, message);
  }

  private async handleConnection(ws: WebSocket, req: http.IncomingMessage): Promise<void> {
    let url: URL;
    try {
      url = new URL(req.url ?? "/ws", `http://${req.headers.host ?? "localhost"}`);
    } catch {
      this.sendRaw(ws, { type: "error", error: "Invalid WebSocket URL" });
      ws.close(1008, "Invalid URL");
      return;
    }

    const matchId = url.searchParams.get("matchId")?.trim();
    if (!matchId) {
      this.sendRaw(ws, { type: "error", error: "Query parameter 'matchId' is required" });
      ws.close(1008, "Missing matchId");
      return;
    }

    const sinceRaw = url.searchParams.get("since")?.trim();
    let since = 0;
    if (sinceRaw !== undefined && sinceRaw !== "") {
      if (!/^\d+$/.test(sinceRaw)) {
        this.sendRaw(ws, {
          type: "error",
          error: "Query parameter 'since' must be a non-negative integer",
        });
        ws.close(1008, "Invalid since");
        return;
      }
      since = Number.parseInt(sinceRaw, 10);
    }

    const match = await this.matchRepo.findMatchById(matchId);
    if (!match) {
      this.sendRaw(ws, { type: "error", error: `Match "${matchId}" not found` });
      ws.close(1008, "Match not found");
      return;
    }

    // Step 1: Subscribe & start buffering BEFORE reading the DB so no live ball can slip through a gap.
    const client: ClientState = {
      ws,
      matchId,
      replaying: true,
      lastSentSeq: since,
      buffer: [],
    };

    this.clients.add(client);
    let room = this.matchClients.get(matchId);
    if (!room) {
      room = new Set();
      this.matchClients.set(matchId, room);
    }
    room.add(client);
    await this.ensureMatchSubscription(matchId);

    const onClose = () => {
      this.clients.delete(client);
      const currentRoom = this.matchClients.get(matchId);
      currentRoom?.delete(client);
      void this.cleanupMatchSubscriptionIfEmpty(matchId);
    };
    ws.on("close", onClose);
    ws.on("error", onClose);

    try {
      // Step 2: Replay all persisted balls with seq > since from the database in ascending order.
      const [missedBalls, cycleBalls, latestMatch] = await Promise.all([
        this.matchRepo.getBallsSince(matchId, since),
        this.matchRepo.getBallsForCycle(matchId, match.currentCycleId),
        this.matchRepo.findMatchById(matchId),
      ]);

      if (ws.readyState !== WebSocket.OPEN) {
        return;
      }

      const activeMatch = latestMatch ?? match;
      const latestScore = computeMatchScore({
        matchId: activeMatch.id,
        cycleId: activeMatch.currentCycleId,
        teamA: activeMatch.teamA,
        teamB: activeMatch.teamB,
        oversLimit: activeMatch.oversLimit,
        currentInnings: activeMatch.currentInnings,
        lastSeq: activeMatch.lastSeq,
        cycleBalls,
      });

      const sentAt = Date.now();
      for (const ball of missedBalls) {
        this.sendMessage(client, {
          type: "ball",
          matchId,
          seq: ball.seq,
          ball,
          sentAt,
          replayed: true,
        });
      }

      // Step 3: Flush buffered live messages synchronously.
      // Sort buffered balls by seq ascending and de-duplicate against lastSentSeq.
      const bufferedBalls = client.buffer
        .filter((msg): msg is WsBallMessage => msg.type === "ball")
        .sort((a, b) => a.seq - b.seq);
      const bufferedOther = client.buffer.filter((msg) => msg.type !== "ball");

      for (const ballMsg of bufferedBalls) {
        this.sendMessage(client, ballMsg);
      }
      for (const otherMsg of bufferedOther) {
        this.sendRaw(ws, otherMsg);
      }

      client.buffer = [];
      client.replaying = false;

      const ready: WsReadyMessage = {
        type: "ready",
        matchId,
        lastSeq: client.lastSentSeq,
        replayedCount: missedBalls.length,
        score: latestScore,
      };
      this.sendRaw(ws, ready);
    } catch (err) {
      console.error(`WebSocket replay failed for match "${matchId}":`, err);
      this.sendRaw(ws, { type: "error", error: "Failed to replay match history" });
      ws.close(1011, "Replay error");
    }
  }

  async close(): Promise<void> {
    for (const client of this.clients) {
      client.ws.close(1001, "Server shutting down");
    }
    this.clients.clear();
    this.matchClients.clear();
    for (const unsub of this.subscribedMatches.values()) {
      await unsub();
    }
    this.subscribedMatches.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    await this.bus.close();
  }
}

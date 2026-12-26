import http from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { afterEach, describe, expect, it } from "vitest";
import type { WsServerMessage } from "@krikbuzz/shared";
import { createApp } from "../src/app.js";
import { MatchSimulator } from "../src/services/simulator.js";
import { MatchWebSocketHub } from "../src/services/wsHub.js";
import { InMemoryMatchRepository } from "./helpers/inMemoryMatchRepo.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

const TEST_SECRET = "test-jwt-secret-that-is-plenty-long";

interface RunningServer {
  server: http.Server;
  wsHub: MatchWebSocketHub;
  simulator: MatchSimulator;
  matchRepo: InMemoryMatchRepository;
  wsUrl: string;
}

const activeServers: RunningServer[] = [];

async function startTestServer(): Promise<RunningServer> {
  const userRepo = new InMemoryUserRepository();
  const matchRepo = new InMemoryMatchRepository();
  matchRepo.seedMatch({ id: "demo", oversLimit: 20 });

  let wsHub!: MatchWebSocketHub;
  const simulator = new MatchSimulator({
    matchRepo,
    intervalMs: 2500,
    rng: () => 0.5,
    onBallSaved: async ({ ball, score }) => {
      await wsHub.publishBall(ball, score);
    },
  });

  const app = createApp({
    userRepo,
    matchRepo,
    simulator,
    jwtSecret: TEST_SECRET,
  });

  const server = http.createServer(app);
  wsHub = new MatchWebSocketHub({ server, matchRepo });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as AddressInfo;

  const running: RunningServer = {
    server,
    wsHub,
    simulator,
    matchRepo,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
  };
  activeServers.push(running);
  return running;
}

function collectMessages(
  url: string,
  stopWhen: (msgs: WsServerMessage[]) => boolean,
  timeoutMs = 5000
): Promise<{ messages: WsServerMessage[]; closeCode?: number }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: WsServerMessage[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        ws.close();
        reject(new Error(`Timed out waiting for WS messages. Got ${messages.length} messages.`));
      }
    }, timeoutMs);

    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString()) as WsServerMessage;
      messages.push(msg);
      if (!settled && stopWhen(messages)) {
        settled = true;
        clearTimeout(timer);
        ws.close();
        resolve({ messages });
      }
    });

    ws.on("close", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ messages, closeCode: code });
      }
    });

    ws.on("error", (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop()!;
    srv.simulator.stopAll();
    await srv.wsHub.close();
    await new Promise<void>((resolve) => srv.server.close(() => resolve()));
  }
});

describe("WebSocket /ws contract, replay, and fan-out", () => {
  it("replays missed balls after since in ascending order with zero gaps/duplicates", async () => {
    const { simulator, wsUrl } = await startTestServer();
    for (let i = 0; i < 5; i++) {
      await simulator.step("demo");
    }

    const { messages } = await collectMessages(
      `${wsUrl}?matchId=demo&since=2`,
      (msgs) => msgs.some((m) => m.type === "ready")
    );

    const ballMsgs = messages.filter((m) => m.type === "ball");
    expect(ballMsgs.map((m) => m.seq)).toEqual([3, 4, 5]);
    for (const m of ballMsgs) {
      expect(m.type).toBe("ball");
      expect(Number.isInteger(m.seq)).toBe(true);
    }

    const ready = messages.find((m) => m.type === "ready");
    expect(ready).toMatchObject({ type: "ready", matchId: "demo", lastSeq: 5, replayedCount: 3 });
  });

  it("buffers live balls during DB replay and flushes without gaps or duplicates", async () => {
    const { matchRepo, simulator, wsHub, wsUrl } = await startTestServer();
    for (let i = 0; i < 5; i++) {
      await simulator.step("demo");
    }

    // Intercept getBallsSince to pause replay while live balls arrive (including a duplicate seq=5).
    const originalGetBallsSince = matchRepo.getBallsSince.bind(matchRepo);
    let releaseReplay!: () => void;
    let replayStarted!: () => void;
    const replayGate = new Promise<void>((resolve) => {
      releaseReplay = resolve;
    });
    const replayStartedPromise = new Promise<void>((resolve) => {
      replayStarted = resolve;
    });

    matchRepo.getBallsSince = async (matchId, sinceSeq, limit) => {
      const snapshot = await originalGetBallsSince(matchId, sinceSeq, limit);
      replayStarted();
      await replayGate;
      return snapshot;
    };

    const clientPromise = collectMessages(
      `${wsUrl}?matchId=demo&since=2`,
      (msgs) => msgs.some((m) => m.type === "ready")
    );

    await replayStartedPromise;

    // Duplicate ball seq=5 hits the buffer during replay; live balls 6 and 7 also arrive.
    const [ball5] = await originalGetBallsSince("demo", 4, 1);
    await wsHub.publishBall(ball5!);
    await simulator.step("demo"); // seq 6
    await simulator.step("demo"); // seq 7

    releaseReplay();

    const { messages } = await clientPromise;
    const seqs = messages.filter((m) => m.type === "ball").map((m) => m.seq);
    expect(seqs).toEqual([3, 4, 5, 6, 7]);

    const ready = messages.find((m) => m.type === "ready");
    expect(ready).toMatchObject({ type: "ready", lastSeq: 7 });
  });

  it("rejects invalid matchId or since with close code 1008", async () => {
    const { wsUrl } = await startTestServer();

    const missing = await collectMessages(wsUrl, () => false);
    expect(missing.closeCode).toBe(1008);

    const badSince = await collectMessages(`${wsUrl}?matchId=demo&since=-3`, () => false);
    expect(badSince.closeCode).toBe(1008);

    const unknown = await collectMessages(`${wsUrl}?matchId=unknown&since=0`, () => false);
    expect(unknown.closeCode).toBe(1008);
  });

  it("delivers live balls to 50 concurrent WebSocket clients within 1s with 0 misses", async () => {
    const { simulator, wsUrl } = await startTestServer();
    const clientCount = 50;
    const targetBalls = 3;

    const sockets: WebSocket[] = [];
    const receivedSeqs: number[][] = Array.from({ length: clientCount }, () => []);
    const latencies: number[] = [];

    const readyPromises = Array.from({ length: clientCount }, (_, idx) => {
      return new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`${wsUrl}?matchId=demo&since=0`);
        sockets.push(ws);
        ws.on("message", (raw) => {
          const msg = JSON.parse(raw.toString()) as WsServerMessage;
          if (msg.type === "ready") {
            resolve();
          } else if (msg.type === "ball") {
            receivedSeqs[idx]!.push(msg.seq);
            latencies.push(Math.max(0, Date.now() - msg.sentAt));
          }
        });
        ws.on("error", reject);
      });
    });

    await Promise.all(readyPromises);

    const allDelivered = Promise.all(
      sockets.map(
        (ws, idx) =>
          new Promise<void>((resolve) => {
            const check = () => {
              if (receivedSeqs[idx]!.length >= targetBalls) {
                resolve();
              }
            };
            ws.on("message", check);
            check();
          })
      )
    );

    for (let i = 0; i < targetBalls; i++) {
      await simulator.step("demo");
    }

    await allDelivered;
    for (const ws of sockets) {
      ws.close();
    }

    for (const seqs of receivedSeqs) {
      expect(seqs).toEqual([1, 2, 3]);
    }
    const maxLatencyMs = Math.max(...latencies);
    expect(maxLatencyMs).toBeLessThan(1000);
  });
});

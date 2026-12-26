import http from "node:http";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { PrismaUserRepository } from "./repositories/userRepo.js";
import { PrismaMatchRepository } from "./repositories/matchRepo.js";
import { PrismaPredictionRepository } from "./repositories/predictionRepo.js";
import { PrismaChatRepository } from "./repositories/chatRepo.js";
import { PrismaInningsSummaryRepository } from "./repositories/summaryRepo.js";
import { MatchSimulator } from "./services/simulator.js";
import { MatchWebSocketHub } from "./services/wsHub.js";
import { InMemoryRealtimeBus, type RealtimeBus } from "./services/realtimeBus.js";
import { RedisRealtimeBus } from "./services/redisRealtimeBus.js";
import { RedisLeaderElection } from "./services/leaderElection.js";
import { PredictionService } from "./services/predictions.js";
import { ModerationService } from "./services/moderation.js";
import { SlidingWindowRateLimiter } from "./services/rateLimiter.js";
import { createAiProvider } from "./services/aiProvider.js";
import { createAiModerator } from "./services/aiModeration.js";
import { CommentaryService } from "./services/commentary.js";
import { AskMatchService } from "./services/askMatch.js";
import { InningsSummaryService } from "./services/inningsSummary.js";
import { CatchUpService } from "./services/catchUp.js";
import { CricketMatchSyncService } from "./services/cricketMatchSync.js";

const env = loadEnv();
const userRepo = new PrismaUserRepository(prisma);
const matchRepo = new PrismaMatchRepository(prisma);
const predictionRepo = new PrismaPredictionRepository(prisma);
const chatRepo = new PrismaChatRepository(prisma);
const summaryRepo = new PrismaInningsSummaryRepository(prisma);
const predictionService = new PredictionService(matchRepo, predictionRepo);
const aiProvider = createAiProvider({
  provider: env.AI_PROVIDER,
  geminiApiKey: env.GEMINI_API_KEY,
  groqApiKey: env.GROQ_API_KEY,
});
const moderationService = new ModerationService(createAiModerator(aiProvider));
const chatRateLimiter = new SlidingWindowRateLimiter(5, 10_000);
const askMatchService = new AskMatchService(matchRepo, aiProvider, predictionService);
const catchUpService = new CatchUpService(matchRepo, aiProvider);
const inningsSummaryService = new InningsSummaryService(aiProvider, summaryRepo);
const cricketMatchSync = new CricketMatchSyncService(prisma, {
  apiKey: env.CRICKET_API_KEY,
  apiUrl: env.CRICKET_API_URL,
  scorecardUrl: env.CRICKET_SCORECARD_URL,
  intervalMs: env.CRICKET_SYNC_INTERVAL_MS,
});
cricketMatchSync.start();

const bus: RealtimeBus = env.REDIS_URL
  ? new RedisRealtimeBus(env.REDIS_URL)
  : new InMemoryRealtimeBus();

let wsHub: MatchWebSocketHub;
const commentaryService = new CommentaryService(
  aiProvider,
  matchRepo,
  async ({ matchId, seq, commentary }) => {
    await wsHub.publishEvent(matchId, {
      type: "commentary",
      matchId,
      seq,
      commentary,
      sentAt: Date.now(),
    });
  }
);

const simulator = new MatchSimulator({
  matchRepo,
  intervalMs: 2500,
  onBallSaved: async ({ ball, match, score, inningsEnded, previousCycleId }) => {
    // Strictly after DB commit in simulator.step().
    await wsHub.publishBall(ball, score);

    // Generate one-line AI commentary asynchronously (never delays live ball delivery).
    commentaryService.enqueue(ball);

    // Score predictions automatically when an over completes (or innings ends early).
    const scored = await predictionService.scoreOverIfComplete({
      matchId: ball.matchId,
      cycleId: previousCycleId,
      ball,
      inningsEnded,
    });
    if (scored) {
      await wsHub.publishEvent(ball.matchId, {
        type: "prediction_scored",
        matchId: scored.matchId,
        cycleId: scored.cycleId,
        innings: scored.innings,
        over: scored.over,
        actualRuns: scored.actualRuns,
        sentAt: Date.now(),
      });
    }

    // Generate AI innings summary with 3 highlights asynchronously when an innings finishes.
    if (inningsEnded) {
      void (async () => {
        try {
          const cycleBalls = await matchRepo.getBallsForCycle(match.id, previousCycleId);
          const inningsBalls = cycleBalls.filter((b) => b.innings === ball.innings);
          const summary = await inningsSummaryService.generate({
            matchId: match.id,
            cycleId: previousCycleId,
            innings: ball.innings,
            battingTeam: ball.battingTeam,
            bowlingTeam: ball.bowlingTeam,
            oversLimit: match.oversLimit,
            inningsBalls,
          });
          await wsHub.publishEvent(match.id, {
            type: "innings_summary",
            matchId: summary.matchId,
            cycleId: summary.cycleId,
            innings: summary.innings,
            summary: summary.summary,
            highlights: summary.highlights,
            sentAt: Date.now(),
          });
        } catch (err) {
          console.error("Failed to generate innings summary:", err);
        }
      })();
    }
  },
});

const app = createApp({
  userRepo,
  matchRepo,
  simulator,
  predictionService,
  chatRepo,
  chatRateLimiter,
  moderationService,
  askMatchService,
  catchUpService,
  summaryRepo,
  getWsStats: () => wsHub.getStats(),
  onChatMessageAccepted: async (message) => {
    await wsHub.publishEvent(message.matchId, {
      type: "chat",
      matchId: message.matchId,
      message,
      sentAt: Date.now(),
    });
  },
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  corsOrigin: env.CORS_ORIGIN,
});

const server = http.createServer(app);
wsHub = new MatchWebSocketHub({ server, matchRepo, bus });

let leaderElection: RedisLeaderElection | null = null;

function startDemoSimulatorIfPresent(): void {
  void matchRepo.findMatchById("demo").then((demo) => {
    if (!demo) return;
    if (demo.isSimPaused) {
      console.log('Match "demo" is paused; simulator will wait for admin resume.');
    } else {
      simulator.start("demo");
      console.log('Started simulator for match "demo" (every 2.5s).');
    }
  });
}

server.listen(env.PORT, () => {
  console.log(`Krikbuzz Live API listening on http://localhost:${env.PORT}`);
  console.log(`WebSocket endpoint ready at ws://localhost:${env.PORT}/ws?matchId=demo&since=0`);

  if (env.REDIS_URL) {
    console.log("Redis pub/sub enabled — running distributed leader election for simulator.");
    leaderElection = new RedisLeaderElection(env.REDIS_URL);
    leaderElection.start({
      onAcquire: () => {
        console.log(`[leader:${leaderElection?.instanceId}] Acquired simulator leadership.`);
        startDemoSimulatorIfPresent();
      },
      onLose: () => {
        console.log(`[leader:${leaderElection?.instanceId}] Lost simulator leadership; stopping local loop.`);
        simulator.stopAll();
      },
    });
  } else {
    startDemoSimulatorIfPresent();
  }
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down gracefully...`);
  simulator.stopAll();
  cricketMatchSync.stop();
  if (leaderElection) {
    await leaderElection.stop();
  }
  await wsHub.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

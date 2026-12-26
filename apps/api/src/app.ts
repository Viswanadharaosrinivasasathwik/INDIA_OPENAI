import express, { type Express } from "express";
import cors from "cors";
import type { ChatMessageDTO } from "@krikbuzz/shared";
import { createHealthRouter } from "./routes/health.js";
import { createAuthRouter } from "./routes/auth.js";
import { createMatchesRouter } from "./routes/matches.js";
import { createPredictionsRouter } from "./routes/predictions.js";
import { createChatRouter } from "./routes/chat.js";
import { createAskRouter } from "./routes/ask.js";
import { createExtrasRouter } from "./routes/extras.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import type { UserRepository } from "./repositories/userRepo.js";
import type { MatchRepository } from "./repositories/matchRepo.js";
import type { ChatRepository } from "./repositories/chatRepo.js";
import { MatchSimulator } from "./services/simulator.js";
import type { PredictionService } from "./services/predictions.js";
import type { SlidingWindowRateLimiter } from "./services/rateLimiter.js";
import type { ModerationService } from "./services/moderation.js";
import type { AskMatchService } from "./services/askMatch.js";
import type { CatchUpService } from "./services/catchUp.js";
import type { InningsSummaryRepository } from "./services/inningsSummary.js";
import type { WsHubStats } from "./services/wsHub.js";

export interface AppDependencies {
  userRepo: UserRepository;
  matchRepo?: MatchRepository;
  simulator?: MatchSimulator;
  predictionService?: PredictionService;
  chatRepo?: ChatRepository;
  chatRateLimiter?: SlidingWindowRateLimiter;
  moderationService?: ModerationService;
  askMatchService?: AskMatchService;
  catchUpService?: CatchUpService;
  summaryRepo?: InningsSummaryRepository;
  getWsStats?: () => WsHubStats;
  onChatMessageAccepted?: (message: ChatMessageDTO) => void | Promise<void>;
  jwtSecret: string;
  jwtExpiresIn?: string;
  corsOrigin?: string;
}

export function createApp({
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
  getWsStats,
  onChatMessageAccepted,
  jwtSecret,
  jwtExpiresIn = "7d",
  corsOrigin = "http://localhost:3000",
}: AppDependencies): Express {
  const app = express();

  app.use(
    cors({
      origin: corsOrigin.split(",").map((origin) => origin.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "64kb" }));

  app.use("/api/health", createHealthRouter());
  app.use(
    "/api/auth",
    createAuthRouter({ userRepo, jwtSecret, jwtExpiresIn })
  );

  if (matchRepo) {
    const activeSimulator = simulator ?? new MatchSimulator({ matchRepo });
    app.use(
      "/api/matches",
      createMatchesRouter({ matchRepo, simulator: activeSimulator, jwtSecret })
    );

    if (predictionService) {
      app.use(
        "/api/matches",
        createPredictionsRouter({ matchRepo, predictionService, jwtSecret })
      );
    }

    if (chatRepo) {
      app.use(
        "/api/matches",
        createChatRouter({
          matchRepo,
          chatRepo,
          jwtSecret,
          rateLimiter: chatRateLimiter,
          moderationService,
          onMessageAccepted: onChatMessageAccepted,
        })
      );
    }

    if (askMatchService) {
      app.use(
        "/api/matches",
        createAskRouter({ matchRepo, askMatchService })
      );
    }

    app.use(
      "/api/matches",
      createExtrasRouter({
        matchRepo,
        simulator: activeSimulator,
        catchUpService,
        summaryRepo,
        getWsStats,
        jwtSecret,
      })
    );
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

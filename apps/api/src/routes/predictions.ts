import { Router } from "express";
import { createPredictionSchema } from "@krikbuzz/shared";
import { createRequireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import type { MatchRepository } from "../repositories/matchRepo.js";
import type { PredictionService } from "../services/predictions.js";

export interface PredictionsRouterOptions {
  matchRepo: MatchRepository;
  predictionService: PredictionService;
  jwtSecret: string;
}

export function createPredictionsRouter({
  matchRepo,
  predictionService,
  jwtSecret,
}: PredictionsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(jwtSecret);

  router.post(
    "/:id/predictions",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const matchId = String(req.params.id);
        const userId = req.user?.sub;
        if (!userId) {
          res.status(401).json({ error: "Authentication required" });
          return;
        }

        const parsed = createPredictionSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: "Invalid prediction payload",
            details: parsed.error.flatten().fieldErrors,
          });
          return;
        }

        const prediction = await predictionService.submitPrediction({
          matchId,
          userId,
          innings: parsed.data.innings,
          over: parsed.data.over,
          bucket: parsed.data.bucket,
        });

        res.status(201).json({ prediction });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:id/predictions/me",
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const matchId = String(req.params.id);
        const userId = req.user?.sub;
        if (!userId) {
          res.status(401).json({ error: "Authentication required" });
          return;
        }
        const match = await matchRepo.findMatchById(matchId);
        if (!match) {
          res.status(404).json({ error: `Match "${matchId}" not found` });
          return;
        }
        const predictions = await predictionService.getUserPredictions(matchId, userId);
        res.status(200).json({ predictions });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/:id/leaderboard", async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchRepo.findMatchById(matchId);
      if (!match) {
        res.status(404).json({ error: `Match "${matchId}" not found` });
        return;
      }

      const leaderboard = await predictionService.getLeaderboard(matchId);
      res.status(200).json({ leaderboard });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

import { Router } from "express";
import { createRequireAuth, requireRole } from "../middleware/auth.js";
import type { MatchRepository } from "../repositories/matchRepo.js";
import type { CatchUpService } from "../services/catchUp.js";
import type { InningsSummaryRepository } from "../services/inningsSummary.js";
import type { MatchSimulator } from "../services/simulator.js";
import type { WsHubStats } from "../services/wsHub.js";
import { computeMatchStats } from "../services/matchStats.js";

export interface ExtrasRouterOptions {
  matchRepo: MatchRepository;
  simulator: MatchSimulator;
  catchUpService?: CatchUpService;
  summaryRepo?: InningsSummaryRepository;
  getWsStats?: () => WsHubStats;
  jwtSecret: string;
}

export function createExtrasRouter({
  matchRepo,
  simulator,
  catchUpService,
  summaryRepo,
  getWsStats,
  jwtSecret,
}: ExtrasRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(jwtSecret);

  router.get("/:id/stats", async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchRepo.findMatchById(matchId);
      if (!match) {
        res.status(404).json({ error: `Match "${matchId}" not found` });
        return;
      }
      const balls = await matchRepo.getBallsForCycle(matchId, match.currentCycleId);
      res.status(200).json({
        stats: computeMatchStats(match, balls),
      });
    } catch (err) {
      next(err);
    }
  });

  if (catchUpService) {
    router.get("/:id/catchup", async (req, res, next) => {
      try {
        const matchId = String(req.params.id);
        const match = await matchRepo.findMatchById(matchId);
        if (!match) {
          res.status(404).json({ error: `Match "${matchId}" not found` });
          return;
        }

        const rawSince = String(req.query.since ?? "0").trim();
        if (!/^\d+$/.test(rawSince)) {
          res.status(400).json({ error: "Query parameter 'since' must be a non-negative integer" });
          return;
        }
        const since = Number.parseInt(rawSince, 10);
        const result = await catchUpService.summariseSince(matchId, since);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    });
  }

  if (summaryRepo) {
    router.get("/:id/summaries", async (req, res, next) => {
      try {
        const matchId = String(req.params.id);
        const match = await matchRepo.findMatchById(matchId);
        if (!match) {
          res.status(404).json({ error: `Match "${matchId}" not found` });
          return;
        }
        const summaries = await summaryRepo.listByMatch(matchId, 10);
        res.status(200).json({ summaries });
      } catch (err) {
        next(err);
      }
    });
  }

  router.get(
    "/:id/admin/stats",
    requireAuth,
    requireRole("admin"),
    async (req, res, next) => {
      try {
        const matchId = String(req.params.id);
        const match = await matchRepo.findMatchById(matchId);
        if (!match) {
          res.status(404).json({ error: `Match "${matchId}" not found` });
          return;
        }

        const wsStats = getWsStats?.() ?? {
          totalClients: 0,
          clientsByMatch: {},
          avgDeliveryLatencyMs: 0,
          maxDeliveryLatencyMs: 0,
        };

        res.status(200).json({
          matchId,
          lastSeq: match.lastSeq,
          isSimPaused: match.isSimPaused,
          currentInnings: match.currentInnings,
          currentCycleId: match.currentCycleId,
          connectedFans: wsStats.clientsByMatch[matchId] ?? 0,
          totalConnectedClients: wsStats.totalClients,
          avgDeliveryLatencyMs: wsStats.avgDeliveryLatencyMs,
          maxDeliveryLatencyMs: wsStats.maxDeliveryLatencyMs,
          simulator: simulator.getStatus(matchId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

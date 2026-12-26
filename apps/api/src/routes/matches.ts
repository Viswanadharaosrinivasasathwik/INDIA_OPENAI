import { Router } from "express";
import {
  computeMatchScore,
  simulateActionSchema,
  type BallsResponse,
  type MatchDTO,
} from "@krikbuzz/shared";
import { toMatchDTO, type MatchRepository } from "../repositories/matchRepo.js";
import type { MatchSimulator } from "../services/simulator.js";
import { createRequireAuth, requireRole } from "../middleware/auth.js";

export interface MatchesRouterOptions {
  matchRepo: MatchRepository;
  simulator: MatchSimulator;
  jwtSecret: string;
}

export function createMatchesRouter({
  matchRepo,
  simulator,
  jwtSecret,
}: MatchesRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(jwtSecret);

  router.get("/", async (_req, res, next) => {
    try {
      const storedMatches = await matchRepo.listMatches();
      const matches: MatchDTO[] = await Promise.all(
        storedMatches.map(async (match) => {
          const cycleBalls = await matchRepo.getBallsForCycle(match.id, match.currentCycleId);
          const score = computeMatchScore({
            matchId: match.id,
            cycleId: match.currentCycleId,
            teamA: match.teamA,
            teamB: match.teamB,
            oversLimit: match.oversLimit,
            currentInnings: match.currentInnings,
            lastSeq: match.lastSeq,
            cycleBalls,
          });
          return {
            ...toMatchDTO(match),
            score,
          };
        })
      );

      res.status(200).json({ matches });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match = await matchRepo.findMatchById(matchId);
      if (!match) {
        res.status(404).json({ error: `Match "${matchId}" not found` });
        return;
      }

      const cycleBalls = await matchRepo.getBallsForCycle(match.id, match.currentCycleId);
      const score = computeMatchScore({
        matchId: match.id,
        cycleId: match.currentCycleId,
        teamA: match.teamA,
        teamB: match.teamB,
        oversLimit: match.oversLimit,
        currentInnings: match.currentInnings,
        lastSeq: match.lastSeq,
        cycleBalls,
      });

      res.status(200).json({
        match: {
          ...toMatchDTO(match),
          score,
        },
        simulator: simulator.getStatus(match.id),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id/balls", async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match = await matchRepo.findMatchById(matchId);
      if (!match) {
        res.status(404).json({ error: `Match "${matchId}" not found` });
        return;
      }

      let since = 0;
      if (req.query.since !== undefined) {
        const raw = String(req.query.since).trim();
        if (!/^\d+$/.test(raw)) {
          res.status(400).json({ error: "Query parameter 'since' must be a non-negative integer" });
          return;
        }
        since = Number.parseInt(raw, 10);
      }

      const balls = await matchRepo.getBallsSince(matchId, since);
      const body: BallsResponse = { balls };
      res.status(200).json(body);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/:id/simulate",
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

        const parsed = simulateActionSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          res.status(400).json({
            error: "Invalid simulate payload",
            details: parsed.error.flatten().fieldErrors,
          });
          return;
        }

        const { action } = parsed.data;
        if (action === "start") {
          const status = simulator.start(matchId);
          res.status(200).json({ match: toMatchDTO(match), simulator: status });
          return;
        }
        if (action === "stop") {
          const status = simulator.stop(matchId);
          res.status(200).json({ match: toMatchDTO(match), simulator: status });
          return;
        }
        if (action === "pause") {
          const status = await simulator.pause(matchId);
          const updated = (await matchRepo.findMatchById(matchId)) ?? match;
          res.status(200).json({ match: toMatchDTO(updated), simulator: status });
          return;
        }
        if (action === "resume") {
          const status = await simulator.resume(matchId);
          const updated = (await matchRepo.findMatchById(matchId)) ?? match;
          res.status(200).json({ match: toMatchDTO(updated), simulator: status });
          return;
        }

        const result = await simulator.step(matchId, {
          forceWicket: action === "wicket",
        });

        res.status(201).json({
          match: toMatchDTO(result.match),
          ball: result.ball,
          score: result.score,
          inningsEnded: result.inningsEnded,
          cycleEnded: result.cycleEnded,
          simulator: simulator.getStatus(matchId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

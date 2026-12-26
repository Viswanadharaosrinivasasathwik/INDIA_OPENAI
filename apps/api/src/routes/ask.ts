import { Router } from "express";
import { askMatchSchema, type AskMatchResponse } from "@krikbuzz/shared";
import type { MatchRepository } from "../repositories/matchRepo.js";
import type { AskMatchService } from "../services/askMatch.js";

export interface AskRouterOptions {
  matchRepo: MatchRepository;
  askMatchService: AskMatchService;
}

export function createAskRouter({
  matchRepo,
  askMatchService,
}: AskRouterOptions): Router {
  const router = Router();

  router.post("/:id/ask", async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchRepo.findMatchById(matchId);
      if (!match) {
        res.status(404).json({ error: `Match "${matchId}" not found` });
        return;
      }

      const parsed = askMatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid question payload",
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const { answer } = await askMatchService.ask(matchId, parsed.data.question);
      const body: AskMatchResponse = { answer };
      res.status(200).json(body);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

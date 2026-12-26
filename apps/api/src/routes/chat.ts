import { Router } from "express";
import { createChatMessageSchema, type ChatMessageDTO } from "@krikbuzz/shared";
import { createRequireAuth, type AuthenticatedRequest } from "../middleware/auth.js";
import type { ChatRepository } from "../repositories/chatRepo.js";
import type { MatchRepository } from "../repositories/matchRepo.js";
import { ModerationService } from "../services/moderation.js";
import { SlidingWindowRateLimiter } from "../services/rateLimiter.js";

export interface ChatRouterOptions {
  matchRepo: MatchRepository;
  chatRepo: ChatRepository;
  jwtSecret: string;
  rateLimiter?: SlidingWindowRateLimiter;
  moderationService?: ModerationService;
  onMessageAccepted?: (message: ChatMessageDTO) => void | Promise<void>;
}

export function createChatRouter({
  matchRepo,
  chatRepo,
  jwtSecret,
  rateLimiter = new SlidingWindowRateLimiter(5, 10_000),
  moderationService = new ModerationService(),
  onMessageAccepted,
}: ChatRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(jwtSecret);

  router.get("/:id/chat", async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchRepo.findMatchById(matchId);
      if (!match) {
        res.status(404).json({ error: `Match "${matchId}" not found` });
        return;
      }

      const messages = await chatRepo.listRecent(matchId, 50);
      res.status(200).json({ messages });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/:id/chat",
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

        // Enforce rate limit BEFORE moderation/DB writes to prevent spam & AI cost abuse.
        const limit = rateLimiter.consume(userId);
        if (!limit.allowed) {
          res.setHeader("Retry-After", String(limit.retryAfterSec));
          res.status(429).json({
            error: "Rate limit exceeded: max 5 messages per 10 seconds",
            retryAfterSec: limit.retryAfterSec,
          });
          return;
        }

        const parsed = createChatMessageSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: "Invalid chat message",
            details: parsed.error.flatten().fieldErrors,
          });
          return;
        }

        const modResult = await moderationService.moderate(parsed.data.text);
        if (!modResult.allowed) {
          await chatRepo.create({
            matchId,
            userId,
            text: parsed.data.text,
            flagged: true,
            moderationReason: modResult.reason,
          });
          res.status(422).json({
            error: "Message blocked by moderation",
            reason: modResult.reason,
            source: modResult.source,
          });
          return;
        }

        const saved = await chatRepo.create({
          matchId,
          userId,
          text: parsed.data.text,
          flagged: false,
        });

        if (onMessageAccepted) {
          await onMessageAccepted(saved);
        }

        res.status(201).json({ message: saved });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

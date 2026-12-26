import {
  scorePredictionBucket,
  type BallDTO,
  type LeaderboardEntryDTO,
  type PredictionBucket,
  type PredictionDTO,
} from "@krikbuzz/shared";
import { HttpError } from "../middleware/error.js";
import type { MatchRepository } from "../repositories/matchRepo.js";
import type { PredictionRepository } from "../repositories/predictionRepo.js";

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

export interface ScoredOverResult {
  matchId: string;
  cycleId: string;
  innings: number;
  over: number;
  actualRuns: number;
  scoredCount: number;
}

export class PredictionService {
  constructor(
    private readonly matchRepo: MatchRepository,
    private readonly predictionRepo: PredictionRepository
  ) {}

  async submitPrediction(params: {
    matchId: string;
    userId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionDTO> {
    const { matchId, userId, innings, over, bucket } = params;
    const match = await this.matchRepo.findMatchById(matchId);
    if (!match) {
      throw new HttpError(404, `Match "${matchId}" not found`);
    }

    if (over < 1 || over > match.oversLimit) {
      throw new HttpError(400, `Over must be between 1 and ${match.oversLimit}`);
    }

    if (innings < match.currentInnings) {
      throw new HttpError(409, `Innings ${innings} is already complete and locked`);
    }

    const cycleId = match.currentCycleId;
    const cycleBalls = await this.matchRepo.getBallsForCycle(matchId, cycleId);
    const overStarted = cycleBalls.some((b) => b.innings === innings && b.over === over);
    if (overStarted) {
      throw new HttpError(
        409,
        `Predictions for innings ${innings}, over ${over} are locked because the first delivery has started`
      );
    }

    // Also block past overs in the same innings (safety check if balls skipped).
    if (innings === match.currentInnings) {
      const legalBallsInInnings = cycleBalls.filter(
        (b) => b.innings === innings && b.isLegal
      ).length;
      const currentOpenOver = Math.floor(legalBallsInInnings / 6) + 1;
      if (over < currentOpenOver) {
        throw new HttpError(409, `Over ${over} has already finished and is locked`);
      }
    }

    const existing = await this.predictionRepo.findByUserSlot({
      matchId,
      cycleId,
      userId,
      innings,
      over,
    });
    if (existing) {
      throw new HttpError(
        409,
        `You already predicted innings ${innings}, over ${over} for this match cycle`
      );
    }

    try {
      return await this.predictionRepo.create({
        matchId,
        cycleId,
        userId,
        innings,
        over,
        bucket,
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new HttpError(
          409,
          `You already predicted innings ${innings}, over ${over} for this match cycle`
        );
      }
      throw err;
    }
  }

  async scoreOverIfComplete(params: {
    matchId: string;
    cycleId: string;
    ball: BallDTO;
    inningsEnded: boolean;
  }): Promise<ScoredOverResult | null> {
    const { matchId, cycleId, ball, inningsEnded } = params;
    const cycleBalls = await this.matchRepo.getBallsForCycle(matchId, cycleId);
    const overBalls = cycleBalls.filter(
      (b) => b.innings === ball.innings && b.over === ball.over
    );
    const legalCount = overBalls.filter((b) => b.isLegal).length;

    const overComplete = legalCount >= 6 || inningsEnded;
    if (!overComplete) {
      return null;
    }

    const pending = await this.predictionRepo.findPendingForOver({
      matchId,
      cycleId,
      innings: ball.innings,
      over: ball.over,
    });
    if (pending.length === 0) {
      return null;
    }

    const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
    await Promise.all(
      pending.map((prediction) => {
        const { points } = scorePredictionBucket(prediction.bucket, actualRuns);
        return this.predictionRepo.markScored(prediction.id, points, actualRuns);
      })
    );

    return {
      matchId,
      cycleId,
      innings: ball.innings,
      over: ball.over,
      actualRuns,
      scoredCount: pending.length,
    };
  }

  getLeaderboard(matchId: string, limit = 50): Promise<LeaderboardEntryDTO[]> {
    return this.predictionRepo.getLeaderboard(matchId, limit);
  }

  getUserPredictions(matchId: string, userId: string): Promise<PredictionDTO[]> {
    return this.predictionRepo.findByMatchAndUser(matchId, userId);
  }
}

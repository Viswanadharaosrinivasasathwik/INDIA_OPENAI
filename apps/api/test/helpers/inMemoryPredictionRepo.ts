import crypto from "node:crypto";
import type { LeaderboardEntryDTO, PredictionDTO } from "@krikbuzz/shared";
import type {
  CreatePredictionRecordInput,
  PredictionRepository,
} from "../../src/repositories/predictionRepo.js";
import type { UserRepository } from "../../src/repositories/userRepo.js";

export class InMemoryPredictionRepository implements PredictionRepository {
  private readonly rows = new Map<string, PredictionDTO>();

  constructor(private readonly userRepo: UserRepository) {}

  private slotKey(p: {
    matchId: string;
    cycleId: string;
    userId: string;
    innings: number;
    over: number;
  }): string {
    return `${p.matchId}:${p.cycleId}:${p.userId}:${p.innings}:${p.over}`;
  }

  async create(input: CreatePredictionRecordInput): Promise<PredictionDTO> {
    const existing = await this.findByUserSlot(input);
    if (existing) {
      const err = new Error("Unique constraint failed") as Error & { code: string };
      err.code = "P2002";
      throw err;
    }

    const row: PredictionDTO = {
      id: crypto.randomUUID(),
      matchId: input.matchId,
      cycleId: input.cycleId,
      userId: input.userId,
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      points: 0,
      status: "pending",
      actualRuns: null,
      createdAt: new Date().toISOString(),
    };
    this.rows.set(row.id, row);
    return { ...row };
  }

  async findByUserSlot(params: {
    matchId: string;
    cycleId: string;
    userId: string;
    innings: number;
    over: number;
  }): Promise<PredictionDTO | null> {
    const target = this.slotKey(params);
    for (const row of this.rows.values()) {
      if (this.slotKey(row) === target) {
        return { ...row };
      }
    }
    return null;
  }

  async findPendingForOver(params: {
    matchId: string;
    cycleId: string;
    innings: number;
    over: number;
  }): Promise<PredictionDTO[]> {
    return [...this.rows.values()]
      .filter(
        (r) =>
          r.matchId === params.matchId &&
          r.cycleId === params.cycleId &&
          r.innings === params.innings &&
          r.over === params.over &&
          r.status === "pending"
      )
      .map((r) => ({ ...r }));
  }

  async findByMatchAndUser(matchId: string, userId: string): Promise<PredictionDTO[]> {
    return [...this.rows.values()]
      .filter((r) => r.matchId === matchId && r.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({ ...r }));
  }

  async markScored(id: string, points: number, actualRuns: number): Promise<PredictionDTO> {
    const existing = this.rows.get(id);
    if (!existing) {
      throw new Error(`Prediction "${id}" not found`);
    }
    const updated: PredictionDTO = {
      ...existing,
      points,
      actualRuns,
      status: "scored",
    };
    this.rows.set(id, updated);
    return { ...updated };
  }

  async getLeaderboard(matchId: string, limit = 50): Promise<LeaderboardEntryDTO[]> {
    const totals = new Map<
      string,
      { userId: string; name: string; points: number; predictionsCount: number; correctCount: number; nearCount: number }
    >();

    for (const row of this.rows.values()) {
      if (row.matchId !== matchId || row.status !== "scored") {
        continue;
      }
      const user = await this.userRepo.findById(row.userId);
      const current = totals.get(row.userId) ?? {
        userId: row.userId,
        name: user?.name ?? "Unknown",
        points: 0,
        predictionsCount: 0,
        correctCount: 0,
        nearCount: 0,
      };
      current.points += row.points;
      current.predictionsCount += 1;
      if (row.points === 10) current.correctCount += 1;
      else if (row.points === 3) current.nearCount += 1;
      totals.set(row.userId, current);
    }

    return [...totals.values()]
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
        return a.name.localeCompare(b.name);
      })
      .slice(0, limit)
      .map((entry, idx) => ({ rank: idx + 1, ...entry }));
  }
}

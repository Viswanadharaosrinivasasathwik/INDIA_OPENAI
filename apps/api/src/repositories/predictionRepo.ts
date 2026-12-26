import type {
  Prediction,
  PredictionBucket as PrismaPredictionBucket,
  PrismaClient,
} from "@prisma/client";
import type {
  LeaderboardEntryDTO,
  PredictionBucket,
  PredictionDTO,
} from "@krikbuzz/shared";

const TO_PRISMA_BUCKET: Record<PredictionBucket, PrismaPredictionBucket> = {
  "0-5": "low",
  "6-10": "medium",
  "11+": "high",
};

const FROM_PRISMA_BUCKET: Record<PrismaPredictionBucket, PredictionBucket> = {
  low: "0-5",
  medium: "6-10",
  high: "11+",
};

export interface CreatePredictionRecordInput {
  matchId: string;
  cycleId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
}

export interface PredictionRepository {
  create(input: CreatePredictionRecordInput): Promise<PredictionDTO>;
  findByUserSlot(params: {
    matchId: string;
    cycleId: string;
    userId: string;
    innings: number;
    over: number;
  }): Promise<PredictionDTO | null>;
  findPendingForOver(params: {
    matchId: string;
    cycleId: string;
    innings: number;
    over: number;
  }): Promise<PredictionDTO[]>;
  findByMatchAndUser(matchId: string, userId: string): Promise<PredictionDTO[]>;
  markScored(id: string, points: number, actualRuns: number): Promise<PredictionDTO>;
  getLeaderboard(matchId: string, limit?: number): Promise<LeaderboardEntryDTO[]>;
}

function toPredictionDTO(row: Prediction): PredictionDTO {
  return {
    id: row.id,
    matchId: row.matchId,
    cycleId: row.cycleId,
    userId: row.userId,
    innings: row.innings,
    over: row.over,
    bucket: FROM_PRISMA_BUCKET[row.bucket],
    points: row.points,
    status: row.status,
    actualRuns: row.actualRuns,
    createdAt: row.createdAt.toISOString(),
  };
}

export class PrismaPredictionRepository implements PredictionRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(input: CreatePredictionRecordInput): Promise<PredictionDTO> {
    const created = await this.db.prediction.create({
      data: {
        matchId: input.matchId,
        cycleId: input.cycleId,
        userId: input.userId,
        innings: input.innings,
        over: input.over,
        bucket: TO_PRISMA_BUCKET[input.bucket],
        status: "pending",
        points: 0,
      },
    });
    return toPredictionDTO(created);
  }

  async findByUserSlot(params: {
    matchId: string;
    cycleId: string;
    userId: string;
    innings: number;
    over: number;
  }): Promise<PredictionDTO | null> {
    const row = await this.db.prediction.findUnique({
      where: {
        matchId_cycleId_userId_innings_over: {
          matchId: params.matchId,
          cycleId: params.cycleId,
          userId: params.userId,
          innings: params.innings,
          over: params.over,
        },
      },
    });
    return row ? toPredictionDTO(row) : null;
  }

  async findPendingForOver(params: {
    matchId: string;
    cycleId: string;
    innings: number;
    over: number;
  }): Promise<PredictionDTO[]> {
    const rows = await this.db.prediction.findMany({
      where: {
        matchId: params.matchId,
        cycleId: params.cycleId,
        innings: params.innings,
        over: params.over,
        status: "pending",
      },
    });
    return rows.map(toPredictionDTO);
  }

  async findByMatchAndUser(matchId: string, userId: string): Promise<PredictionDTO[]> {
    const rows = await this.db.prediction.findMany({
      where: { matchId, userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return rows.map(toPredictionDTO);
  }

  async markScored(id: string, points: number, actualRuns: number): Promise<PredictionDTO> {
    const updated = await this.db.prediction.update({
      where: { id },
      data: {
        points,
        actualRuns,
        status: "scored",
      },
    });
    return toPredictionDTO(updated);
  }

  async getLeaderboard(matchId: string, limit = 50): Promise<LeaderboardEntryDTO[]> {
    const rows = await this.db.prediction.findMany({
      where: { matchId, status: "scored" },
      include: {
        user: {
          select: { id: true, name: true },
        },
      },
    });

    const totals = new Map<
      string,
      { userId: string; name: string; points: number; predictionsCount: number; correctCount: number; nearCount: number }
    >();

    for (const row of rows) {
      const current = totals.get(row.userId) ?? {
        userId: row.user.id,
        name: row.user.name,
        points: 0,
        predictionsCount: 0,
        correctCount: 0,
        nearCount: 0,
      };
      current.points += row.points;
      current.predictionsCount += 1;
      if (row.points === 10) {
        current.correctCount += 1;
      } else if (row.points === 3) {
        current.nearCount += 1;
      }
      totals.set(row.userId, current);
    }

    return [...totals.values()]
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
        return a.name.localeCompare(b.name);
      })
      .slice(0, limit)
      .map((entry, idx) => ({
        rank: idx + 1,
        ...entry,
      }));
  }
}

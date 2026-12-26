import type { PrismaClient } from "@prisma/client";
import type {
  InningsSummaryDTO,
  InningsSummaryRepository,
} from "../services/inningsSummary.js";

export class PrismaInningsSummaryRepository implements InningsSummaryRepository {
  constructor(private readonly db: PrismaClient) {}

  async save(input: {
    matchId: string;
    cycleId: string;
    innings: number;
    summary: string;
    highlights: string[];
  }): Promise<InningsSummaryDTO> {
    const saved = await this.db.inningsSummary.upsert({
      where: {
        matchId_cycleId_innings: {
          matchId: input.matchId,
          cycleId: input.cycleId,
          innings: input.innings,
        },
      },
      update: {
        summary: input.summary,
        highlights: input.highlights,
      },
      create: {
        matchId: input.matchId,
        cycleId: input.cycleId,
        innings: input.innings,
        summary: input.summary,
        highlights: input.highlights,
      },
    });

    return {
      matchId: saved.matchId,
      cycleId: saved.cycleId,
      innings: saved.innings,
      summary: saved.summary,
      highlights: saved.highlights,
      createdAt: saved.createdAt.toISOString(),
    };
  }

  async listByMatch(matchId: string, limit = 10): Promise<InningsSummaryDTO[]> {
    const rows = await this.db.inningsSummary.findMany({
      where: { matchId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return rows.map((row) => ({
      matchId: row.matchId,
      cycleId: row.cycleId,
      innings: row.innings,
      summary: row.summary,
      highlights: row.highlights,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}

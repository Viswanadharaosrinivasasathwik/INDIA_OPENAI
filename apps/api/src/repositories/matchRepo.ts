import type { Ball, Match, PrismaClient, Prisma } from "@prisma/client";
import type { BallDTO, ExtraType, MatchDTO, MatchStatus } from "@krikbuzz/shared";

export interface StoredMatch {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  venue: string;
  status: MatchStatus;
  oversLimit: number;
  currentInnings: number;
  currentCycleId: string;
  lastSeq: number;
  isSimPaused: boolean;
  scheduledAt: Date | null;
  externalId: string | null;
  externalStatus: string | null;
  externalScore: Prisma.JsonValue | null;
  externalScorecard: Prisma.JsonValue | null;
  source: string | null;
  lastSyncedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateBallInput {
  matchId: string;
  cycleId: string;
  innings: number;
  over: number;
  ballInOver: number;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatter: string | null;
  commentary: string | null;
}

export interface UpdateMatchStateInput {
  currentInnings?: number;
  currentCycleId?: string;
  status?: MatchStatus;
  isSimPaused?: boolean;
}

export interface MatchRepository {
  listMatches(): Promise<StoredMatch[]>;
  findMatchById(id: string): Promise<StoredMatch | null>;
  getBallsSince(matchId: string, sinceSeq: number, limit?: number): Promise<BallDTO[]>;
  getBallsForCycle(matchId: string, cycleId: string): Promise<BallDTO[]>;
  updateBallCommentary(ballId: string, commentary: string): Promise<void>;
  appendBallAndUpdateMatch(
    ballInput: CreateBallInput,
    matchUpdate?: UpdateMatchStateInput
  ): Promise<{ ball: BallDTO; match: StoredMatch }>;
  updateMatchState(matchId: string, update: UpdateMatchStateInput): Promise<StoredMatch>;
}

export function toBallDTO(ball: Ball): BallDTO {
  return {
    id: ball.id,
    matchId: ball.matchId,
    cycleId: ball.cycleId,
    seq: ball.seq,
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    battingTeam: ball.battingTeam,
    bowlingTeam: ball.bowlingTeam,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    commentary: ball.commentary,
    createdAt: ball.createdAt.toISOString(),
  };
}

export function toMatchDTO(match: StoredMatch): MatchDTO {
  return {
    id: match.id,
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    venue: match.venue,
    status: match.status,
    oversLimit: match.oversLimit,
    currentInnings: match.currentInnings,
    currentCycleId: match.currentCycleId,
    lastSeq: match.lastSeq,
    isSimPaused: match.isSimPaused,
    scheduledAt: match.scheduledAt?.toISOString() ?? null,
    externalId: match.externalId,
    externalStatus: match.externalStatus,
    externalScore:
      (match.externalScore as Array<Record<string, unknown>> | null) ?? null,
    externalScorecard:
      (match.externalScorecard as Array<Record<string, unknown>> | null) ?? null,
    source: match.source,
    lastSyncedAt: match.lastSyncedAt?.toISOString() ?? null,
    createdAt: match.createdAt.toISOString(),
    updatedAt: match.updatedAt.toISOString(),
  };
}

function toStoredMatch(match: Match): StoredMatch {
  return {
    id: match.id,
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    venue: match.venue,
    status: match.status,
    oversLimit: match.oversLimit,
    currentInnings: match.currentInnings,
    currentCycleId: match.currentCycleId,
    lastSeq: match.lastSeq,
    isSimPaused: match.isSimPaused,
    scheduledAt: match.scheduledAt,
    externalId: match.externalId,
    externalStatus: match.externalStatus,
    externalScore: match.externalScore,
    externalScorecard: match.externalScorecard,
    source: match.source,
    lastSyncedAt: match.lastSyncedAt,
    createdAt: match.createdAt,
    updatedAt: match.updatedAt,
  };
}

export class PrismaMatchRepository implements MatchRepository {
  constructor(private readonly db: PrismaClient) {}

  async listMatches(): Promise<StoredMatch[]> {
    const matches = await this.db.match.findMany({ orderBy: { createdAt: "asc" } });
    return matches.map(toStoredMatch);
  }

  async findMatchById(id: string): Promise<StoredMatch | null> {
    const match = await this.db.match.findUnique({ where: { id } });
    return match ? toStoredMatch(match) : null;
  }

  async getBallsSince(matchId: string, sinceSeq: number, limit = 5000): Promise<BallDTO[]> {
    const balls = await this.db.ball.findMany({
      where: {
        matchId,
        seq: { gt: sinceSeq },
      },
      orderBy: { seq: "asc" },
      take: limit,
    });
    return balls.map(toBallDTO);
  }

  async getBallsForCycle(matchId: string, cycleId: string): Promise<BallDTO[]> {
    const balls = await this.db.ball.findMany({
      where: { matchId, cycleId },
      orderBy: { seq: "asc" },
    });
    return balls.map(toBallDTO);
  }

  async updateBallCommentary(ballId: string, commentary: string): Promise<void> {
    await this.db.ball.update({
      where: { id: ballId },
      data: { commentary },
    });
  }

  async appendBallAndUpdateMatch(
    ballInput: CreateBallInput,
    matchUpdate?: UpdateMatchStateInput
  ): Promise<{ ball: BallDTO; match: StoredMatch }> {
    return this.db.$transaction(async (tx) => {
      const updatedMatch = await tx.match.update({
        where: { id: ballInput.matchId },
        data: {
          lastSeq: { increment: 1 },
          ...(matchUpdate?.currentInnings !== undefined
            ? { currentInnings: matchUpdate.currentInnings }
            : {}),
          ...(matchUpdate?.currentCycleId !== undefined
            ? { currentCycleId: matchUpdate.currentCycleId }
            : {}),
          ...(matchUpdate?.status !== undefined ? { status: matchUpdate.status } : {}),
          ...(matchUpdate?.isSimPaused !== undefined
            ? { isSimPaused: matchUpdate.isSimPaused }
            : {}),
        },
      });

      const createdBall = await tx.ball.create({
        data: {
          matchId: ballInput.matchId,
          cycleId: ballInput.cycleId,
          seq: updatedMatch.lastSeq,
          innings: ballInput.innings,
          over: ballInput.over,
          ballInOver: ballInput.ballInOver,
          battingTeam: ballInput.battingTeam,
          bowlingTeam: ballInput.bowlingTeam,
          batter: ballInput.batter,
          bowler: ballInput.bowler,
          runsOffBat: ballInput.runsOffBat,
          extras: ballInput.extras,
          totalRuns: ballInput.totalRuns,
          extraType: ballInput.extraType,
          isLegal: ballInput.isLegal,
          isWicket: ballInput.isWicket,
          wicketType: ballInput.wicketType,
          dismissedBatter: ballInput.dismissedBatter,
          commentary: ballInput.commentary,
        },
      });

      return { ball: toBallDTO(createdBall), match: toStoredMatch(updatedMatch) };
    });
  }

  async updateMatchState(matchId: string, update: UpdateMatchStateInput): Promise<StoredMatch> {
    const updated = await this.db.match.update({
      where: { id: matchId },
      data: update,
    });
    return toStoredMatch(updated);
  }
}

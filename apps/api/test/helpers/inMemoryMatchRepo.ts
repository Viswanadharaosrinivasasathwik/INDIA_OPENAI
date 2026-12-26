import crypto from "node:crypto";
import type { BallDTO } from "@krikbuzz/shared";
import type {
  CreateBallInput,
  MatchRepository,
  StoredMatch,
  UpdateMatchStateInput,
} from "../../src/repositories/matchRepo.js";

export class InMemoryMatchRepository implements MatchRepository {
  private readonly matches = new Map<string, StoredMatch>();
  private readonly ballsByMatch = new Map<string, BallDTO[]>();

  seedMatch(overrides: Partial<StoredMatch> & { id: string }): StoredMatch {
    const now = new Date();
    const match: StoredMatch = {
      id: overrides.id,
      title: overrides.title ?? "India vs Australia — Live Demo",
      teamA: overrides.teamA ?? "IND",
      teamB: overrides.teamB ?? "AUS",
      venue: overrides.venue ?? "Wankhede Stadium, Mumbai",
      status: overrides.status ?? "live",
      oversLimit: overrides.oversLimit ?? 20,
      currentInnings: overrides.currentInnings ?? 1,
      currentCycleId: overrides.currentCycleId ?? crypto.randomUUID(),
      lastSeq: overrides.lastSeq ?? 0,
      isSimPaused: overrides.isSimPaused ?? false,
      scheduledAt: overrides.scheduledAt ?? null,
      externalId: overrides.externalId ?? null,
      externalStatus: overrides.externalStatus ?? null,
      externalScore: overrides.externalScore ?? null,
      externalScorecard: overrides.externalScorecard ?? null,
      source: overrides.source ?? null,
      lastSyncedAt: overrides.lastSyncedAt ?? null,
      createdAt: overrides.createdAt ?? now,
      updatedAt: overrides.updatedAt ?? now,
    };
    this.matches.set(match.id, match);
    if (!this.ballsByMatch.has(match.id)) {
      this.ballsByMatch.set(match.id, []);
    }
    return { ...match };
  }

  async listMatches(): Promise<StoredMatch[]> {
    return [...this.matches.values()].map((m) => ({ ...m }));
  }

  async findMatchById(id: string): Promise<StoredMatch | null> {
    const found = this.matches.get(id);
    return found ? { ...found } : null;
  }

  async getBallsSince(matchId: string, sinceSeq: number, limit = 5000): Promise<BallDTO[]> {
    const balls = this.ballsByMatch.get(matchId) ?? [];
    return balls
      .filter((b) => b.seq > sinceSeq)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit)
      .map((b) => ({ ...b }));
  }

  async getBallsForCycle(matchId: string, cycleId: string): Promise<BallDTO[]> {
    const balls = this.ballsByMatch.get(matchId) ?? [];
    return balls
      .filter((b) => b.cycleId === cycleId)
      .sort((a, b) => a.seq - b.seq)
      .map((b) => ({ ...b }));
  }

  async updateBallCommentary(ballId: string, commentary: string): Promise<void> {
    for (const list of this.ballsByMatch.values()) {
      const target = list.find((b) => b.id === ballId);
      if (target) {
        target.commentary = commentary;
        return;
      }
    }
  }

  async appendBallAndUpdateMatch(
    ballInput: CreateBallInput,
    matchUpdate?: UpdateMatchStateInput
  ): Promise<{ ball: BallDTO; match: StoredMatch }> {
    const match = this.matches.get(ballInput.matchId);
    if (!match) {
      throw new Error(`Match "${ballInput.matchId}" not found`);
    }

    const nextSeq = match.lastSeq + 1;
    const updatedMatch: StoredMatch = {
      ...match,
      lastSeq: nextSeq,
      currentInnings: matchUpdate?.currentInnings ?? match.currentInnings,
      currentCycleId: matchUpdate?.currentCycleId ?? match.currentCycleId,
      status: matchUpdate?.status ?? match.status,
      isSimPaused: matchUpdate?.isSimPaused ?? match.isSimPaused,
      updatedAt: new Date(),
    };
    this.matches.set(match.id, updatedMatch);

    const ball: BallDTO = {
      id: crypto.randomUUID(),
      ...ballInput,
      seq: nextSeq,
      createdAt: new Date().toISOString(),
    };

    const list = this.ballsByMatch.get(match.id) ?? [];
    list.push(ball);
    this.ballsByMatch.set(match.id, list);

    return { ball: { ...ball }, match: { ...updatedMatch } };
  }

  async updateMatchState(matchId: string, update: UpdateMatchStateInput): Promise<StoredMatch> {
    const match = this.matches.get(matchId);
    if (!match) {
      throw new Error(`Match "${matchId}" not found`);
    }
    const updated: StoredMatch = {
      ...match,
      currentInnings: update.currentInnings ?? match.currentInnings,
      currentCycleId: update.currentCycleId ?? match.currentCycleId,
      status: update.status ?? match.status,
      isSimPaused: update.isSimPaused ?? match.isSimPaused,
      updatedAt: new Date(),
    };
    this.matches.set(matchId, updated);
    return { ...updated };
  }
}

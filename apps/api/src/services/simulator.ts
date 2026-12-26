import crypto from "node:crypto";
import {
  computeInningsScore,
  computeMatchScore,
  getNextDeliverySlot,
  isLegalDelivery,
  type BallDTO,
  type ExtraType,
  type MatchScoreDTO,
} from "@krikbuzz/shared";
import type {
  CreateBallInput,
  MatchRepository,
  StoredMatch,
} from "../repositories/matchRepo.js";

const TEAM_PLAYERS: Record<string, { batters: string[]; bowlers: string[] }> = {
  IND: {
    batters: [
      "R. Sharma",
      "Y. Jaiswal",
      "V. Kohli",
      "S. Yadav",
      "R. Pant",
      "H. Pandya",
      "R. Jadeja",
      "A. Patel",
      "K. Yadav",
      "J. Bumrah",
      "M. Siraj",
    ],
    bowlers: ["J. Bumrah", "M. Siraj", "H. Pandya", "A. Patel", "K. Yadav"],
  },
  AUS: {
    batters: [
      "T. Head",
      "M. Marsh",
      "S. Smith",
      "G. Maxwell",
      "M. Stoinis",
      "J. Inglis",
      "T. David",
      "P. Cummins",
      "M. Starc",
      "A. Zampa",
      "J. Hazlewood",
    ],
    bowlers: ["M. Starc", "J. Hazlewood", "P. Cummins", "A. Zampa", "G. Maxwell"],
  },
};

const WICKET_TYPES = ["bowled", "caught", "lbw", "run out", "stumped"];

function getRoster(team: string): { batters: string[]; bowlers: string[] } {
  return (
    TEAM_PLAYERS[team] ?? {
      batters: Array.from({ length: 11 }, (_, i) => `${team} Batter ${i + 1}`),
      bowlers: Array.from({ length: 5 }, (_, i) => `${team} Bowler ${i + 1}`),
    }
  );
}

interface DeliveryOutcome {
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
}

function rollDeliveryOutcome(rng: () => number, forceWicket: boolean): DeliveryOutcome {
  if (forceWicket) {
    const wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)] ?? "bowled";
    return {
      runsOffBat: 0,
      extras: 0,
      extraType: "none",
      isWicket: true,
      wicketType,
    };
  }

  const r = rng();
  if (r < 0.05) {
    return { runsOffBat: 0, extras: 1, extraType: "wide", isWicket: false, wicketType: null };
  }
  if (r < 0.08) {
    const batRuns = rng() < 0.3 ? 4 : rng() < 0.5 ? 1 : 0;
    return {
      runsOffBat: batRuns,
      extras: 1,
      extraType: "noball",
      isWicket: false,
      wicketType: null,
    };
  }
  if (r < 0.13) {
    const wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)] ?? "caught";
    return {
      runsOffBat: 0,
      extras: 0,
      extraType: "none",
      isWicket: true,
      wicketType,
    };
  }
  if (r < 0.35) {
    return { runsOffBat: 0, extras: 0, extraType: "none", isWicket: false, wicketType: null };
  }
  if (r < 0.65) {
    return { runsOffBat: 1, extras: 0, extraType: "none", isWicket: false, wicketType: null };
  }
  if (r < 0.78) {
    return { runsOffBat: 2, extras: 0, extraType: "none", isWicket: false, wicketType: null };
  }
  if (r < 0.91) {
    return { runsOffBat: 4, extras: 0, extraType: "none", isWicket: false, wicketType: null };
  }
  return { runsOffBat: 6, extras: 0, extraType: "none", isWicket: false, wicketType: null };
}

export interface BallSavedEvent {
  ball: BallDTO;
  match: StoredMatch;
  score: MatchScoreDTO;
  inningsEnded: boolean;
  cycleEnded: boolean;
  previousCycleId: string;
}

export interface SimulatorOptions {
  matchRepo: MatchRepository;
  intervalMs?: number;
  rng?: () => number;
  onBallSaved?: (event: BallSavedEvent) => void | Promise<void>;
}

export interface SimulatorStepResult {
  ball: BallDTO;
  match: StoredMatch;
  score: MatchScoreDTO;
  inningsEnded: boolean;
  cycleEnded: boolean;
}

export interface SimulatorStatus {
  running: boolean;
  paused: boolean;
  intervalMs: number;
}

export class MatchSimulator {
  private readonly matchRepo: MatchRepository;
  private readonly intervalMs: number;
  private readonly rng: () => number;
  private readonly onBallSaved?: (event: BallSavedEvent) => void | Promise<void>;

  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly inFlight = new Set<string>();
  private readonly pausedMatches = new Set<string>();

  constructor(options: SimulatorOptions) {
    this.matchRepo = options.matchRepo;
    this.intervalMs = options.intervalMs ?? 2500;
    this.rng = options.rng ?? Math.random;
    this.onBallSaved = options.onBallSaved;
  }

  getStatus(matchId: string): SimulatorStatus {
    return {
      running: this.timers.has(matchId),
      paused: this.pausedMatches.has(matchId),
      intervalMs: this.intervalMs,
    };
  }

  start(matchId: string): SimulatorStatus {
    this.pausedMatches.delete(matchId);
    if (this.timers.has(matchId)) {
      return this.getStatus(matchId);
    }

    const timer = setInterval(() => {
      if (this.pausedMatches.has(matchId) || this.inFlight.has(matchId)) {
        return;
      }
      void this.step(matchId).catch((err) => {
        console.error(`Simulator tick failed for match "${matchId}":`, err);
      });
    }, this.intervalMs);

    // Don't keep test/CLI processes alive if only the interval remains.
    timer.unref?.();
    this.timers.set(matchId, timer);
    return this.getStatus(matchId);
  }

  stop(matchId: string): SimulatorStatus {
    const timer = this.timers.get(matchId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(matchId);
    }
    this.pausedMatches.delete(matchId);
    return this.getStatus(matchId);
  }

  async pause(matchId: string): Promise<SimulatorStatus> {
    this.pausedMatches.add(matchId);
    await this.matchRepo.updateMatchState(matchId, { isSimPaused: true });
    return this.getStatus(matchId);
  }

  async resume(matchId: string): Promise<SimulatorStatus> {
    this.pausedMatches.delete(matchId);
    await this.matchRepo.updateMatchState(matchId, { isSimPaused: false });
    if (!this.timers.has(matchId)) {
      this.start(matchId);
    }
    return this.getStatus(matchId);
  }

  stopAll(): void {
    for (const matchId of [...this.timers.keys()]) {
      this.stop(matchId);
    }
  }

  async step(
    matchId: string,
    options: { forceWicket?: boolean } = {}
  ): Promise<SimulatorStepResult> {
    if (this.inFlight.has(matchId)) {
      throw new Error(`Simulator step already in progress for match "${matchId}"`);
    }

    this.inFlight.add(matchId);
    try {
      const match = await this.matchRepo.findMatchById(matchId);
      if (!match) {
        throw new Error(`Match "${matchId}" not found`);
      }

      const previousCycleId = match.currentCycleId;
      const cycleBalls = await this.matchRepo.getBallsForCycle(match.id, previousCycleId);
      const currentInnings = match.currentInnings;
      const battingTeam = currentInnings === 1 ? match.teamA : match.teamB;
      const bowlingTeam = currentInnings === 1 ? match.teamB : match.teamA;

      const innings1Balls = cycleBalls.filter((b) => b.innings === 1);
      const currentInningsBalls = cycleBalls.filter((b) => b.innings === currentInnings);

      const target =
        currentInnings === 2
          ? innings1Balls.reduce((sum, b) => sum + b.totalRuns, 0) + 1
          : null;

      const beforeScore = computeInningsScore({
        balls: currentInningsBalls,
        innings: currentInnings,
        battingTeam,
        bowlingTeam,
        oversLimit: match.oversLimit,
        target,
      });

      const slot = getNextDeliverySlot(beforeScore.legalBalls);
      const battingRoster = getRoster(battingTeam);
      const bowlingRoster = getRoster(bowlingTeam);
      const strikerIdx = Math.min(beforeScore.wickets, battingRoster.batters.length - 1);
      const bowlerIdx = (slot.over - 1) % bowlingRoster.bowlers.length;

      const batter = battingRoster.batters[strikerIdx] ?? `${battingTeam} Batter`;
      const bowler = bowlingRoster.bowlers[bowlerIdx] ?? `${bowlingTeam} Bowler`;

      const outcome = rollDeliveryOutcome(this.rng, Boolean(options.forceWicket));
      const isLegal = isLegalDelivery(outcome.extraType);
      const totalRuns = outcome.runsOffBat + outcome.extras;

      const ballInput: CreateBallInput = {
        matchId: match.id,
        cycleId: previousCycleId,
        innings: currentInnings,
        over: slot.over,
        ballInOver: slot.ballInOver,
        battingTeam,
        bowlingTeam,
        batter,
        bowler,
        runsOffBat: outcome.runsOffBat,
        extras: outcome.extras,
        totalRuns,
        extraType: outcome.extraType,
        isLegal,
        isWicket: outcome.isWicket,
        wicketType: outcome.wicketType,
        dismissedBatter: outcome.isWicket ? batter : null,
        commentary: null,
      };

      const projectedBall: BallDTO = {
        ...ballInput,
        id: "projected",
        seq: match.lastSeq + 1,
        createdAt: new Date().toISOString(),
      };
      const projectedScore = computeInningsScore({
        balls: [...currentInningsBalls, projectedBall],
        innings: currentInnings,
        battingTeam,
        bowlingTeam,
        oversLimit: match.oversLimit,
        target,
      });

      let inningsEnded = false;
      let cycleEnded = false;
      let nextInnings = currentInnings;
      let nextCycleId = previousCycleId;

      if (projectedScore.isComplete) {
        inningsEnded = true;
        if (currentInnings === 1) {
          nextInnings = 2;
        } else {
          // Loop forever: new cycleId, back to innings 1, while seq keeps incrementing.
          cycleEnded = true;
          nextInnings = 1;
          nextCycleId = crypto.randomUUID();
        }
      }

      const { ball, match: updatedMatch } = await this.matchRepo.appendBallAndUpdateMatch(
        ballInput,
        inningsEnded
          ? {
              currentInnings: nextInnings,
              currentCycleId: nextCycleId,
              status: "live",
            }
          : { status: "live" }
      );

      const score = computeMatchScore({
        matchId: updatedMatch.id,
        cycleId: previousCycleId,
        teamA: updatedMatch.teamA,
        teamB: updatedMatch.teamB,
        oversLimit: updatedMatch.oversLimit,
        currentInnings,
        lastSeq: updatedMatch.lastSeq,
        cycleBalls: [...cycleBalls, ball],
      });

      // Persist-before-broadcast guarantee: onBallSaved runs strictly after DB commit.
      if (this.onBallSaved) {
        await this.onBallSaved({
          ball,
          match: updatedMatch,
          score,
          inningsEnded,
          cycleEnded,
          previousCycleId,
        });
      }

      return {
        ball,
        match: updatedMatch,
        score,
        inningsEnded,
        cycleEnded,
      };
    } finally {
      this.inFlight.delete(matchId);
    }
  }
}

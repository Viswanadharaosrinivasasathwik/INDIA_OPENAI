import {
  formatOvers,
  type BallDTO,
} from "@krikbuzz/shared";
import type { StoredMatch } from "../repositories/matchRepo.js";
import { getTeamRoster } from "./teamRosters.js";

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dismissed: boolean;
  dismissal: string | null;
}

export interface BowlerStat {
  name: string;
  overs: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  economy: number;
}

export interface InningsStat {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: number;
  target: number | null;
  batting: BatterStat[];
  bowling: BowlerStat[];
}

export interface TeamMatchStat {
  team: string;
  playingXI: string[];
  bowlers: string[];
  innings: InningsStat[];
}

export interface WinPrediction {
  predictedTeam: string;
  teamAProbability: number;
  teamBProbability: number;
  confidence: number;
  summary: string;
}

export interface MatchStats {
  matchId: string;
  cycleId: string;
  teams: [TeamMatchStat, TeamMatchStat];
  innings: InningsStat[];
  winPrediction: WinPrediction;
  result: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function summarizeInnings(
  innings: number,
  battingTeam: string,
  bowlingTeam: string,
  balls: BallDTO[],
  target: number | null
): InningsStat {
  const batterMap = new Map<string, BatterStat>();
  const bowlerMap = new Map<string, BowlerStat>();
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;

  for (const ball of balls) {
    runs += ball.totalRuns;
    extras += ball.extras;
    if (ball.isLegal) legalBalls += 1;
    if (ball.isWicket) wickets += 1;

    const batter = batterMap.get(ball.batter) ?? {
      name: ball.batter,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      dismissed: false,
      dismissal: null,
    };
    batter.runs += ball.runsOffBat;
    if (ball.isLegal) batter.balls += 1;
    if (ball.runsOffBat === 4) batter.fours += 1;
    if (ball.runsOffBat === 6) batter.sixes += 1;
    if (ball.isWicket && ball.dismissedBatter === ball.batter) {
      batter.dismissed = true;
      batter.dismissal = ball.wicketType ?? "out";
    }
    batterMap.set(ball.batter, batter);

    const bowler = bowlerMap.get(ball.bowler) ?? {
      name: ball.bowler,
      overs: "0.0",
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      economy: 0,
    };
    bowler.runs += ball.totalRuns;
    if (ball.isLegal) bowler.legalBalls += 1;
    if (ball.isWicket) bowler.wickets += 1;
    bowlerMap.set(ball.bowler, bowler);
  }

  const bowling = [...bowlerMap.values()]
    .map((entry) => ({
      ...entry,
      overs: formatOvers(entry.legalBalls),
      economy:
        entry.legalBalls === 0
          ? 0
          : Number(((entry.runs * 6) / entry.legalBalls).toFixed(2)),
    }))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: legalBalls === 0 ? 0 : Number(((runs * 6) / legalBalls).toFixed(2)),
    extras,
    target,
    batting: [...batterMap.values()].sort((a, b) => b.runs - a.runs),
    bowling,
  };
}

function predictWinner(
  match: StoredMatch,
  innings: InningsStat[]
): WinPrediction {
  const first = innings[0];
  const second = innings[1];

  if (!first) {
    return {
      predictedTeam: match.teamA,
      teamAProbability: 50,
      teamBProbability: 50,
      confidence: 0,
      summary: "The match is level. The first ball will begin the live projection.",
    };
  }

  let teamAProbability = 50;
  let summary: string;

  if (!second) {
    teamAProbability = clamp(
      50 + (first.runRate - 8) * 3 - first.wickets * 1.5,
      25,
      75
    );
    summary = `${first.battingTeam} are projected from their current run rate and wickets.`;
  } else {
    const target = first.runs + 1;
    const remainingRuns = Math.max(0, target - second.runs);
    const ballsLeft = Math.max(0, match.oversLimit * 6 - second.legalBalls);
    const requiredRunRate =
      ballsLeft === 0 ? Infinity : (remainingRuns * 6) / ballsLeft;
    const expectedRunRate = second.runRate;
    const battingTeam = second.battingTeam;

    if (remainingRuns === 0) {
      teamAProbability = battingTeam === match.teamA ? 100 : 0;
      summary = `${battingTeam} have completed the chase.`;
    } else if (second.wickets >= 10 || ballsLeft === 0) {
      teamAProbability = battingTeam === match.teamA ? 0 : 100;
      summary = `${battingTeam} can no longer complete the chase.`;
    } else {
      const battingProbability = clamp(
        50 + (expectedRunRate - requiredRunRate) * 6 - second.wickets * 2,
        5,
        95
      );
      teamAProbability =
        battingTeam === match.teamA ? battingProbability : 100 - battingProbability;
      summary = `${battingTeam} need ${remainingRuns} runs from ${ballsLeft} balls at a required rate of ${requiredRunRate.toFixed(2)}.`;
    }
  }

  const teamA = Number(teamAProbability.toFixed(1));
  const teamB = Number((100 - teamA).toFixed(1));
  const predictedTeam = teamA >= teamB ? match.teamA : match.teamB;
  return {
    predictedTeam,
    teamAProbability: teamA,
    teamBProbability: teamB,
    confidence: Number((Math.abs(teamA - 50) * 2).toFixed(1)),
    summary,
  };
}

export function computeMatchStats(match: StoredMatch, balls: BallDTO[]): MatchStats {
  const firstInningsRuns = balls
    .filter((ball) => ball.innings === 1)
    .reduce((sum, ball) => sum + ball.totalRuns, 0);
  const innings = [1, 2]
    .map((inningsNumber) => {
      const inningsBalls = balls.filter((ball) => ball.innings === inningsNumber);
      if (inningsBalls.length === 0) return null;
      const battingTeam =
        inningsNumber === 1 ? match.teamA : match.teamB;
      const bowlingTeam =
        inningsNumber === 1 ? match.teamB : match.teamA;
      const target =
        inningsNumber === 2
          ? firstInningsRuns + 1
          : null;
      return summarizeInnings(
        inningsNumber,
        battingTeam,
        bowlingTeam,
        inningsBalls,
        target
      );
    })
    .filter((entry): entry is InningsStat => entry !== null);

  const teamA = getTeamRoster(match.teamA);
  const teamB = getTeamRoster(match.teamB);
  const teams: [TeamMatchStat, TeamMatchStat] = [
    {
      team: match.teamA,
      playingXI: teamA.batters,
      bowlers: teamA.bowlers,
      innings: innings.filter((entry) => entry.battingTeam === match.teamA),
    },
    {
      team: match.teamB,
      playingXI: teamB.batters,
      bowlers: teamB.bowlers,
      innings: innings.filter((entry) => entry.battingTeam === match.teamB),
    },
  ];

  const winPrediction = predictWinner(match, innings);
  const current = innings.at(-1);
  const result =
    current && current.target !== null
      ? `${current.battingTeam} need ${Math.max(0, current.target - current.runs)} runs from ${Math.max(0, match.oversLimit * 6 - current.legalBalls)} balls.`
      : current
        ? `${current.battingTeam} ${current.runs}/${current.wickets} after ${current.overs} overs.`
        : "Match statistics will appear after the first delivery.";

  return {
    matchId: match.id,
    cycleId: match.currentCycleId,
    teams,
    innings,
    winPrediction,
    result,
  };
}

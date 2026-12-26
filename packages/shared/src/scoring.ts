import type { BallDTO, ExtraType, InningsScoreDTO, MatchScoreDTO, PredictionBucket } from "./schemas.js";

const BUCKET_ORDER: readonly PredictionBucket[] = ["0-5", "6-10", "11+"];

export function runsToBucket(runs: number): PredictionBucket {
  if (runs <= 5) {
    return "0-5";
  }
  if (runs <= 10) {
    return "6-10";
  }
  return "11+";
}

export function scorePredictionBucket(
  predicted: PredictionBucket,
  actualRuns: number
): { points: number; actualBucket: PredictionBucket; outcome: "exact" | "near" | "miss" } {
  const actualBucket = runsToBucket(actualRuns);
  const diff = Math.abs(BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actualBucket));
  if (diff === 0) {
    return { points: 10, actualBucket, outcome: "exact" };
  }
  if (diff === 1) {
    return { points: 3, actualBucket, outcome: "near" };
  }
  return { points: 0, actualBucket, outcome: "miss" };
}

export function isLegalDelivery(extraType: ExtraType): boolean {
  return extraType !== "wide" && extraType !== "noball";
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const remainder = safeBalls % 6;
  return `${completedOvers}.${remainder}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) {
    return 0;
  }
  return Number(((runs / legalBalls) * 6).toFixed(2));
}

export function getNextDeliverySlot(legalBallsInInnings: number): {
  over: number;
  ballInOver: number;
} {
  const safeBalls = Math.max(0, Math.floor(legalBallsInInnings));
  return {
    over: Math.floor(safeBalls / 6) + 1,
    ballInOver: (safeBalls % 6) + 1,
  };
}

export function computeInningsScore(params: {
  balls: readonly BallDTO[];
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  oversLimit: number;
  target?: number | null;
}): InningsScoreDTO {
  const { balls, innings, battingTeam, bowlingTeam, oversLimit, target = null } = params;

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let wides = 0;
  let noBalls = 0;

  for (const ball of balls) {
    runs += ball.totalRuns;
    extras += ball.extras;
    if (ball.extraType === "wide") {
      wides += ball.extras;
    } else if (ball.extraType === "noball") {
      noBalls += ball.extras;
    }
    if (ball.isWicket) {
      wickets += 1;
    }
    if (ball.isLegal) {
      legalBalls += 1;
    }
  }

  const maxLegalBalls = oversLimit * 6;
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  const overs = formatOvers(legalBalls);
  const runRate = calculateRunRate(runs, legalBalls);

  const chasedDown = target !== null && runs >= target;
  const isComplete = wickets >= 10 || legalBalls >= maxLegalBalls || chasedDown;

  let requiredRuns: number | null = null;
  let requiredRunRate: number | null = null;
  if (target !== null) {
    requiredRuns = Math.max(0, target - runs);
    const remainingBalls = Math.max(0, maxLegalBalls - legalBalls);
    requiredRunRate =
      requiredRuns === 0 ? 0 : remainingBalls > 0 ? calculateRunRate(requiredRuns, remainingBalls) : null;
  }

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    completedOvers,
    ballsInCurrentOver,
    overs,
    runRate,
    extras,
    wides,
    noBalls,
    target,
    requiredRuns,
    requiredRunRate,
    isComplete,
  };
}

export function computeMatchScore(params: {
  matchId: string;
  cycleId: string;
  teamA: string;
  teamB: string;
  oversLimit: number;
  currentInnings: number;
  lastSeq: number;
  cycleBalls: readonly BallDTO[];
}): MatchScoreDTO {
  const { matchId, cycleId, teamA, teamB, oversLimit, currentInnings, lastSeq, cycleBalls } = params;

  const sorted = [...cycleBalls].sort((a, b) => a.seq - b.seq);
  const innings1Balls = sorted.filter((b) => b.innings === 1);
  const innings2Balls = sorted.filter((b) => b.innings === 2);

  const innings1Score = computeInningsScore({
    balls: innings1Balls,
    innings: 1,
    battingTeam: teamA,
    bowlingTeam: teamB,
    oversLimit,
  });

  const innings: InningsScoreDTO[] = [innings1Score];
  let activeScore = innings1Score;
  let activeBalls = innings1Balls;

  if (currentInnings >= 2 || innings2Balls.length > 0) {
    const target = innings1Score.runs + 1;
    const innings2Score = computeInningsScore({
      balls: innings2Balls,
      innings: 2,
      battingTeam: teamB,
      bowlingTeam: teamA,
      oversLimit,
      target,
    });
    innings.push(innings2Score);
    if (currentInnings === 2) {
      activeScore = innings2Score;
      activeBalls = innings2Balls;
    }
  }

  const lastActiveBall = activeBalls[activeBalls.length - 1] ?? null;
  const currentOverNumber =
    activeBalls.length === 0
      ? 1
      : getNextDeliverySlot(activeScore.isComplete ? Math.max(0, activeScore.legalBalls - 1) : activeScore.legalBalls).over;
  const currentOverBalls = activeBalls.filter((b) => b.over === currentOverNumber);

  return {
    matchId,
    cycleId,
    currentInnings,
    oversLimit,
    lastSeq,
    battingTeam: activeScore.battingTeam,
    bowlingTeam: activeScore.bowlingTeam,
    runs: activeScore.runs,
    wickets: activeScore.wickets,
    legalBalls: activeScore.legalBalls,
    overs: activeScore.overs,
    runRate: activeScore.runRate,
    target: activeScore.target,
    currentOverBalls,
    innings,
    recentBatter: lastActiveBall?.batter ?? null,
    recentBowler: lastActiveBall?.bowler ?? null,
  };
}

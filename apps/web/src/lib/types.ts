export type UserRole = "fan" | "admin";
export type PredictionBucket = "0-5" | "6-10" | "11+";
export type ExtraType = "none" | "wide" | "noball" | "bye" | "legbye";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface BallDTO {
  id: string;
  matchId: string;
  cycleId: string;
  seq: number;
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
  createdAt: string;
}

export interface InningsScoreDTO {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  completedOvers: number;
  ballsInCurrentOver: number;
  overs: string;
  runRate: number;
  extras: number;
  wides: number;
  noBalls: number;
  target: number | null;
  requiredRuns: number | null;
  requiredRunRate: number | null;
  isComplete: boolean;
}

export interface MatchScoreDTO {
  matchId: string;
  cycleId: string;
  currentInnings: number;
  oversLimit: number;
  lastSeq: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  currentOverBalls: BallDTO[];
  innings: InningsScoreDTO[];
  recentBatter: string | null;
  recentBowler: string | null;
}

export interface MatchDTO {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  venue: string;
  status: string;
  oversLimit: number;
  currentInnings: number;
  currentCycleId: string;
  lastSeq: number;
  isSimPaused: boolean;
  scheduledAt?: string | null;
  externalId?: string | null;
  externalStatus?: string | null;
  externalScore?: Array<Record<string, unknown>> | null;
  externalScorecard?: Array<Record<string, unknown>> | null;
  source?: string | null;
  lastSyncedAt?: string | null;
  score?: MatchScoreDTO;
}

export interface PredictionDTO {
  id: string;
  matchId: string;
  cycleId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number;
  status: "pending" | "scored";
  actualRuns: number | null;
  createdAt: string;
}

export interface LeaderboardEntryDTO {
  rank: number;
  userId: string;
  name: string;
  points: number;
  predictionsCount: number;
  correctCount: number;
  nearCount: number;
}

export interface ChatMessageDTO {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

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

export interface MatchStatsDTO {
  matchId: string;
  cycleId: string;
  teams: [TeamMatchStat, TeamMatchStat];
  innings: InningsStat[];
  winPrediction: {
    predictedTeam: string;
    teamAProbability: number;
    teamBProbability: number;
    confidence: number;
    summary: string;
  };
  result: string;
}

export type ConnectionState = "connecting" | "live" | "reconnecting" | "offline";

export type WsServerMessage =
  | {
      type: "ball";
      matchId: string;
      seq: number;
      ball: BallDTO;
      score?: MatchScoreDTO;
      sentAt: number;
      replayed?: boolean;
    }
  | {
      type: "commentary";
      matchId: string;
      seq: number;
      commentary: string;
      sentAt: number;
    }
  | {
      type: "ready";
      matchId: string;
      lastSeq: number;
      replayedCount: number;
      score?: MatchScoreDTO;
    }
  | {
      type: "chat";
      matchId: string;
      message: ChatMessageDTO;
      sentAt: number;
    }
  | {
      type: "prediction_scored";
      matchId: string;
      cycleId: string;
      innings: number;
      over: number;
      actualRuns: number;
      sentAt: number;
    }
  | {
      type: "innings_summary";
      matchId: string;
      cycleId: string;
      innings: number;
      summary: string;
      highlights: string[];
      sentAt: number;
    }
  | {
      type: "error";
      error: string;
    };

import { z } from "zod";

export const userRoleSchema = z.enum(["fan", "admin"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please provide a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long")
    .max(128, "Password must be at most 128 characters long"),
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters long")
    .max(80, "Name must be at most 80 characters long"),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please provide a valid email address"),
  password: z.string().min(1, "Password is required"),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const predictionBucketSchema = z.enum(["0-5", "6-10", "11+"]);
export type PredictionBucket = z.infer<typeof predictionBucketSchema>;

export const createPredictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(50),
  bucket: predictionBucketSchema,
});
export type CreatePredictionInput = z.infer<typeof createPredictionSchema>;

export const createChatMessageSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(280, "Message must be at most 280 characters"),
});
export type CreateChatMessageInput = z.infer<typeof createChatMessageSchema>;

export const askMatchSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, "Question must be at least 2 characters")
    .max(400, "Question must be at most 400 characters"),
});
export type AskMatchInput = z.infer<typeof askMatchSchema>;

export interface AskMatchResponse {
  answer: string;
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

export const extraTypeSchema = z.enum(["none", "wide", "noball", "bye", "legbye"]);
export type ExtraType = z.infer<typeof extraTypeSchema>;

export const matchStatusSchema = z.enum(["upcoming", "live", "innings_break", "completed"]);
export type MatchStatus = z.infer<typeof matchStatusSchema>;

export const simulateActionSchema = z
  .object({
    action: z.enum(["step", "start", "stop", "pause", "resume", "wicket"]).default("step"),
  })
  .default({ action: "step" });
export type SimulateAction = z.infer<typeof simulateActionSchema>["action"];

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface HealthResponse {
  status: "ok";
}

export interface ApiErrorResponse {
  error: string;
  details?: unknown;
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
  status: MatchStatus;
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
  createdAt: string;
  updatedAt: string;
  score?: MatchScoreDTO;
}

export interface BallsResponse {
  balls: BallDTO[];
}

export interface WsBallMessage {
  type: "ball";
  matchId: string;
  seq: number;
  ball: BallDTO;
  score?: MatchScoreDTO;
  sentAt: number;
  replayed?: boolean;
}

export interface WsCommentaryMessage {
  type: "commentary";
  matchId: string;
  seq: number;
  commentary: string;
  sentAt: number;
}

export interface WsReadyMessage {
  type: "ready";
  matchId: string;
  lastSeq: number;
  replayedCount: number;
  score?: MatchScoreDTO;
}

export interface WsErrorMessage {
  type: "error";
  error: string;
}

export interface WsChatMessage {
  type: "chat";
  matchId: string;
  message: {
    id: string;
    userId: string;
    userName: string;
    text: string;
    createdAt: string;
  };
  sentAt: number;
}

export interface WsInningsSummaryMessage {
  type: "innings_summary";
  matchId: string;
  cycleId: string;
  innings: number;
  summary: string;
  highlights: string[];
  sentAt: number;
}

export interface WsPredictionScoreMessage {
  type: "prediction_scored";
  matchId: string;
  cycleId: string;
  innings: number;
  over: number;
  actualRuns: number;
  sentAt: number;
}

export type WsServerMessage =
  | WsBallMessage
  | WsCommentaryMessage
  | WsReadyMessage
  | WsErrorMessage
  | WsChatMessage
  | WsInningsSummaryMessage
  | WsPredictionScoreMessage;

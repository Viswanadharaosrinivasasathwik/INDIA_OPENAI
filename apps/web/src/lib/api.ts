import type {
  BallDTO,
  ChatMessageDTO,
  LeaderboardEntryDTO,
  MatchDTO,
  MatchStatsDTO,
  PredictionBucket,
  PredictionDTO,
  PublicUser,
} from "./types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
).replace(/\/$/, "");

export const WS_BASE_URL = (
  process.env.NEXT_PUBLIC_WS_URL ??
  API_BASE_URL.replace(/^http/, "ws") + "/ws"
).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly reason?: string,
    public readonly retryAfterSec?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    reason?: string;
    retryAfterSec?: number;
  };

  if (!res.ok) {
    const retryHeader = res.headers.get("Retry-After");
    const retryAfterSec =
      data.retryAfterSec ?? (retryHeader ? Number.parseInt(retryHeader, 10) : undefined);
    throw new ApiError(
      res.status,
      data.error ?? `Request failed (${res.status})`,
      data.reason,
      Number.isFinite(retryAfterSec) ? retryAfterSec : undefined
    );
  }

  return data as T;
}

export const api = {
  signup(body: { email: string; password: string; name: string }) {
    return requestJson<{ token: string; user: PublicUser }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  login(body: { email: string; password: string }) {
    return requestJson<{ token: string; user: PublicUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  me(token: string) {
    return requestJson<{ user: PublicUser }>("/api/auth/me", {}, token);
  },
  getMatches() {
    return requestJson<{ matches: MatchDTO[] }>("/api/matches");
  },
  getMatch(matchId: string) {
    return requestJson<{ match: MatchDTO }>(`/api/matches/${encodeURIComponent(matchId)}`);
  },
  getMatchStats(matchId: string) {
    return requestJson<{ stats: MatchStatsDTO }>(
      `/api/matches/${encodeURIComponent(matchId)}/stats`
    );
  },
  getBallsSince(matchId: string, since: number) {
    return requestJson<{ balls: BallDTO[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
    );
  },
  submitPrediction(
    matchId: string,
    body: { innings: number; over: number; bucket: PredictionBucket },
    token: string
  ) {
    return requestJson<{ prediction: PredictionDTO }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      { method: "POST", body: JSON.stringify(body) },
      token
    );
  },
  getMyPredictions(matchId: string, token: string) {
    return requestJson<{ predictions: PredictionDTO[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
      {},
      token
    );
  },
  getLeaderboard(matchId: string) {
    return requestJson<{ leaderboard: LeaderboardEntryDTO[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
    );
  },
  getChat(matchId: string) {
    return requestJson<{ messages: ChatMessageDTO[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`
    );
  },
  sendChat(matchId: string, text: string, token: string) {
    return requestJson<{ message: ChatMessageDTO }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      { method: "POST", body: JSON.stringify({ text }) },
      token
    );
  },
  askMatch(matchId: string, question: string) {
    return requestJson<{ answer: string }>(
      `/api/matches/${encodeURIComponent(matchId)}/ask`,
      { method: "POST", body: JSON.stringify({ question }) }
    );
  },
  getCatchUp(matchId: string, since: number) {
    return requestJson<{
      since: number;
      latestSeq: number;
      ballsCount: number;
      stats: {
        runs: number;
        wickets: number;
        fours: number;
        sixes: number;
        extras: number;
        oversBowled: string;
        dismissals: string[];
      };
      summary: string;
    }>(`/api/matches/${encodeURIComponent(matchId)}/catchup?since=${since}`);
  },
  getAdminStats(matchId: string, token: string) {
    return requestJson<{
      matchId: string;
      lastSeq: number;
      isSimPaused: boolean;
      currentInnings: number;
      connectedFans: number;
      totalConnectedClients: number;
      avgDeliveryLatencyMs: number;
      maxDeliveryLatencyMs: number;
      simulator: { running: boolean; paused: boolean; intervalMs: number };
    }>(`/api/matches/${encodeURIComponent(matchId)}/admin/stats`, {}, token);
  },
  simulateAction(
    matchId: string,
    action: "step" | "pause" | "resume" | "wicket",
    token: string
  ) {
    return requestJson<{
      simulator: { running: boolean; paused: boolean; intervalMs: number };
    }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      { method: "POST", body: JSON.stringify({ action }) },
      token
    );
  },
};

export function formatDeliveryPill(ball: BallDTO): {
  label: string;
  className: string;
  ariaLabel: string;
} {
  if (ball.isWicket) {
    return {
      label: "W",
      className: "bg-rose-600 text-white border-rose-700",
      ariaLabel: `Wicket! ${ball.dismissedBatter ?? ball.batter} out ${ball.wicketType ?? ""}`,
    };
  }
  if (ball.extraType === "wide") {
    return {
      label: `${ball.totalRuns}wd`,
      className: "bg-amber-100 text-amber-900 border-amber-300",
      ariaLabel: `Wide ball, ${ball.totalRuns} extra`,
    };
  }
  if (ball.extraType === "noball") {
    return {
      label: `${ball.totalRuns}nb`,
      className: "bg-amber-100 text-amber-900 border-amber-300",
      ariaLabel: `No ball, ${ball.totalRuns} total runs`,
    };
  }
  if (ball.runsOffBat === 6) {
    return {
      label: "6",
      className: "bg-indigo-600 text-white border-indigo-700",
      ariaLabel: "Six runs",
    };
  }
  if (ball.runsOffBat === 4) {
    return {
      label: "4",
      className: "bg-emerald-600 text-white border-emerald-700",
      ariaLabel: "Four runs",
    };
  }
  if (ball.totalRuns === 0) {
    return {
      label: "0",
      className: "bg-slate-100 text-slate-600 border-slate-300",
      ariaLabel: "Dot ball, zero runs",
    };
  }
  return {
    label: String(ball.totalRuns),
    className: "bg-slate-800 text-white border-slate-900",
    ariaLabel: `${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"}`,
  };
}

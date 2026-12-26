import type { PrismaClient, Prisma } from "@prisma/client";

interface ExternalMatch {
  id?: string;
  name?: string;
  status?: string;
  venue?: string;
  dateTimeGMT?: string;
  teams?: string[];
  teamInfo?: Array<{ shortname?: string }>;
  score?: Array<Record<string, unknown>>;
  matchStarted?: boolean;
  matchEnded?: boolean;
}

interface CricketApiResponse {
  data?: ExternalMatch[];
}

export interface CricketMatchSyncOptions {
  apiKey?: string;
  apiUrl?: string;
  intervalMs?: number;
}

export class CricketMatchSyncService {
  private timer: NodeJS.Timeout | null = null;
  private readonly apiUrl: string;
  private readonly intervalMs: number;

  constructor(
    private readonly db: PrismaClient,
    private readonly options: CricketMatchSyncOptions
  ) {
    this.apiUrl =
      options.apiUrl ?? "https://api.cricapi.com/v1/currentMatches";
    this.intervalMs = options.intervalMs ?? 30_000;
  }

  start(): void {
    if (!this.options.apiKey) {
      console.log("CRICKET_API_KEY is not set; real-match synchronization is disabled.");
      return;
    }
    void this.syncNow().catch((err) => {
      console.error("Initial real-match synchronization failed:", err);
    });
    this.timer = setInterval(() => {
      void this.syncNow().catch((err) => {
        console.error("Real-match synchronization failed:", err);
      });
    }, this.intervalMs);
    this.timer.unref?.();
  }

  async syncNow(): Promise<number> {
    if (!this.options.apiKey) return 0;
    const url = new URL(this.apiUrl);
    url.searchParams.set("apikey", this.options.apiKey);
    url.searchParams.set("offset", "0");

    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`Cricket API returned HTTP ${response.status}`);
    }
    const payload = (await response.json()) as CricketApiResponse;
    const matches = payload.data ?? [];
    let synced = 0;

    for (const external of matches) {
      if (!external.id) continue;
      const teams =
        external.teams ??
        external.teamInfo?.map((team) => team.shortname).filter((team): team is string =>
          Boolean(team)
        ) ??
        [];
      const teamA = teams[0] ?? "Team A";
      const teamB = teams[1] ?? "Team B";
      const status = external.matchEnded
        ? "completed"
        : external.matchStarted
          ? "live"
          : "upcoming";
      const scheduledAt = external.dateTimeGMT
        ? new Date(external.dateTimeGMT)
        : null;
      const score = Array.isArray(external.score) ? external.score : [];

      await this.db.match.upsert({
        where: { externalId: external.id },
        create: {
          id: external.id,
          externalId: external.id,
          title: external.name ?? `${teamA} vs ${teamB}`,
          teamA,
          teamB,
          venue: external.venue ?? "Venue to be announced",
          status,
          oversLimit: 20,
          currentInnings: 1,
          currentCycleId: external.id,
          lastSeq: 0,
          isSimPaused: true,
          scheduledAt:
            scheduledAt && Number.isFinite(scheduledAt.getTime()) ? scheduledAt : null,
          externalStatus: external.status ?? null,
          externalScore: score as Prisma.InputJsonValue,
          source: "cricapi",
          lastSyncedAt: new Date(),
        },
        update: {
          title: external.name ?? `${teamA} vs ${teamB}`,
          teamA,
          teamB,
          venue: external.venue ?? "Venue to be announced",
          status,
          scheduledAt:
            scheduledAt && Number.isFinite(scheduledAt.getTime()) ? scheduledAt : null,
          externalStatus: external.status ?? null,
          externalScore: score as Prisma.InputJsonValue,
          source: "cricapi",
          lastSyncedAt: new Date(),
        },
      });
      synced += 1;
    }

    return synced;
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

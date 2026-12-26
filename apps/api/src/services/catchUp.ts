import { formatOvers } from "@krikbuzz/shared";
import type { MatchRepository } from "../repositories/matchRepo.js";
import type { AiProvider } from "./aiProvider.js";

export interface CatchUpResult {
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
}

/**
 * "What did I miss?" — summarises balls strictly after a fan's last seen seq.
 * All numbers are computed from DB rows; AI only words them.
 */
export class CatchUpService {
  constructor(
    private readonly matchRepo: MatchRepository,
    private readonly aiProvider: AiProvider
  ) {}

  async summariseSince(matchId: string, sinceSeq: number): Promise<CatchUpResult> {
    const balls = await this.matchRepo.getBallsSince(matchId, sinceSeq);
    if (balls.length === 0) {
      return {
        since: sinceSeq,
        latestSeq: sinceSeq,
        ballsCount: 0,
        stats: {
          runs: 0,
          wickets: 0,
          fours: 0,
          sixes: 0,
          extras: 0,
          oversBowled: "0.0",
          dismissals: [],
        },
        summary: "You're completely caught up — no new balls since you were last here.",
      };
    }

    const runs = balls.reduce((s, b) => s + b.totalRuns, 0);
    const wickets = balls.filter((b) => b.isWicket).length;
    const fours = balls.filter((b) => b.runsOffBat === 4).length;
    const sixes = balls.filter((b) => b.runsOffBat === 6).length;
    const extras = balls.reduce((s, b) => s + b.extras, 0);
    const legalBalls = balls.filter((b) => b.isLegal).length;
    const dismissals = balls
      .filter((b) => b.isWicket)
      .map((b) => `${b.dismissedBatter ?? b.batter} (${b.wicketType ?? "out"})`);
    const latestSeq = balls[balls.length - 1]!.seq;
    const oversBowled = formatOvers(legalBalls);

    const stats = {
      runs,
      wickets,
      fours,
      sixes,
      extras,
      oversBowled,
      dismissals,
    };

    const dismissalNote =
      dismissals.length > 0 ? ` Wickets: ${dismissals.slice(-3).join(", ")}.` : "";
    const fallbackSummary = `Since ball #${sinceSeq}, there were ${balls.length} deliveries (${oversBowled} legal ov): ${runs} runs, ${wickets} wicket(s), ${fours} four(s), ${sixes} six(es).${dismissalNote}`;

    let summary = fallbackSummary;
    if (this.aiProvider.isConfigured) {
      try {
        const text = await this.aiProvider.generateText({
          systemPrompt:
            "Summarise what the cricket fan missed in 1-2 short energetic sentences using ONLY the exact numbers in the JSON facts. Do NOT invent any stats.",
          userPrompt: JSON.stringify({ sinceSeq, latestSeq, ballsCount: balls.length, stats }),
          maxTokens: 110,
          temperature: 0.3,
          timeoutMs: 4500,
        });
        const cleaned = text.trim();
        if (cleaned && !cleaned.startsWith("{")) {
          summary = cleaned;
        }
      } catch {
        summary = fallbackSummary;
      }
    }

    return {
      since: sinceSeq,
      latestSeq,
      ballsCount: balls.length,
      stats,
      summary,
    };
  }
}

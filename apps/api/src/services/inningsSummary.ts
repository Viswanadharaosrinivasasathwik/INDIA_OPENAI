import { z } from "zod";
import { computeInningsScore, formatOvers, type BallDTO } from "@krikbuzz/shared";
import { parseJsonObject, type AiProvider } from "./aiProvider.js";

export interface InningsSummaryDTO {
  matchId: string;
  cycleId: string;
  innings: number;
  summary: string;
  highlights: string[];
  createdAt: string;
}

export interface InningsSummaryRepository {
  save(input: {
    matchId: string;
    cycleId: string;
    innings: number;
    summary: string;
    highlights: string[];
  }): Promise<InningsSummaryDTO>;
  listByMatch(matchId: string, limit?: number): Promise<InningsSummaryDTO[]>;
}

const summaryAiSchema = z.object({
  summary: z.string().trim().min(5).max(300),
  highlights: z.array(z.string().trim().min(5).max(180)).length(3),
});

export class InningsSummaryService {
  constructor(
    private readonly aiProvider: AiProvider,
    private readonly summaryRepo?: InningsSummaryRepository
  ) {}

  async generate(params: {
    matchId: string;
    cycleId: string;
    innings: number;
    battingTeam: string;
    bowlingTeam: string;
    oversLimit: number;
    inningsBalls: BallDTO[];
  }): Promise<InningsSummaryDTO> {
    const { matchId, cycleId, innings, battingTeam, bowlingTeam, oversLimit, inningsBalls } = params;

    const score = computeInningsScore({
      balls: inningsBalls,
      innings,
      battingTeam,
      bowlingTeam,
      oversLimit,
    });

    const batterMap = new Map<string, { name: string; runs: number; balls: number }>();
    const bowlerMap = new Map<string, { name: string; wickets: number; runs: number; legalBalls: number }>();
    let fours = 0;
    let sixes = 0;

    for (const ball of inningsBalls) {
      if (ball.runsOffBat === 4) fours += 1;
      if (ball.runsOffBat === 6) sixes += 1;

      const bat = batterMap.get(ball.batter) ?? { name: ball.batter, runs: 0, balls: 0 };
      bat.runs += ball.runsOffBat;
      if (ball.extraType !== "wide") bat.balls += 1;
      batterMap.set(ball.batter, bat);

      const bowl = bowlerMap.get(ball.bowler) ?? { name: ball.bowler, wickets: 0, runs: 0, legalBalls: 0 };
      if (ball.extraType !== "bye" && ball.extraType !== "legbye") bowl.runs += ball.totalRuns;
      if (ball.isLegal) bowl.legalBalls += 1;
      if (ball.isWicket && ball.wicketType !== "run out") bowl.wickets += 1;
      bowlerMap.set(ball.bowler, bowl);
    }

    const topBatter = [...batterMap.values()].sort((a, b) => b.runs - a.runs)[0] ?? null;
    const topBowler = [...bowlerMap.values()].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] ?? null;

    const facts = {
      innings,
      battingTeam,
      bowlingTeam,
      runs: score.runs,
      wickets: score.wickets,
      overs: score.overs,
      runRate: score.runRate,
      fours,
      sixes,
      extras: score.extras,
      topBatter,
      topBowler: topBowler ? { ...topBowler, overs: formatOvers(topBowler.legalBalls) } : null,
    };

    const fallbackSummary = `${battingTeam} finished innings ${innings} on ${score.runs}/${score.wickets} in ${score.overs} overs (RR ${score.runRate}).`;
    const fallbackHighlights = [
      topBatter
        ? `Top scorer: ${topBatter.name} with ${topBatter.runs} off ${topBatter.balls} ball(s).`
        : `${battingTeam} posted ${score.runs} runs.`,
      topBowler
        ? `Lead bowler: ${topBowler.name} took ${topBowler.wickets}/${topBowler.runs} (${formatOvers(topBowler.legalBalls)} ov).`
        : `${bowlingTeam} conceded ${score.extras} extra(s).`,
      `Boundaries hit: ${fours} four(s) and ${sixes} six(es).`,
    ];

    let summary = fallbackSummary;
    let highlights = fallbackHighlights;

    if (this.aiProvider.isConfigured) {
      try {
        const raw = await this.aiProvider.generateText({
          systemPrompt:
            "Write a short cricket innings summary and EXACTLY 3 highlights using ONLY the provided JSON facts. " +
            "Do NOT invent any stats. Respond ONLY with JSON: " +
            '{"summary": string, "highlights": [string, string, string]}.',
          userPrompt: JSON.stringify(facts),
          maxTokens: 220,
          temperature: 0.3,
          jsonMode: true,
          timeoutMs: 6000,
        });
        const parsed = summaryAiSchema.safeParse(parseJsonObject(raw));
        if (parsed.success) {
          summary = parsed.data.summary;
          highlights = parsed.data.highlights;
        }
      } catch {
        // Use factual fallback summary and highlights
      }
    }

    if (this.summaryRepo) {
      return this.summaryRepo.save({ matchId, cycleId, innings, summary, highlights });
    }

    return {
      matchId,
      cycleId,
      innings,
      summary,
      highlights,
      createdAt: new Date().toISOString(),
    };
  }
}

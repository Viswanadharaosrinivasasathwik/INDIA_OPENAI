import type { BallDTO } from "@krikbuzz/shared";
import type { AiProvider } from "./aiProvider.js";
import type { MatchRepository } from "../repositories/matchRepo.js";

export function formatTemplateCommentary(ball: BallDTO): string {
  const overLabel = `${ball.over - 1}.${ball.isLegal ? ball.ballInOver : Math.max(0, ball.ballInOver - 1)}`;

  if (ball.isWicket) {
    const dismissal = ball.wicketType ?? "out";
    return `${overLabel} WICKET! ${ball.bowler} gets ${ball.dismissedBatter ?? ball.batter} (${dismissal})!`;
  }
  if (ball.extraType === "wide") {
    return `${overLabel} Wide ball from ${ball.bowler}, +${ball.totalRuns} extra to ${ball.battingTeam}.`;
  }
  if (ball.extraType === "noball") {
    const extraDetail =
      ball.runsOffBat > 0
        ? `and ${ball.batter} hits ${ball.runsOffBat} off the bat (${ball.totalRuns} total).`
        : `extra run to ${ball.battingTeam}.`;
    return `${overLabel} No-ball from ${ball.bowler}, ${extraDetail}`;
  }
  if (ball.runsOffBat === 6) {
    return `${overLabel} SIX! ${ball.batter} launches ${ball.bowler} way over the rope!`;
  }
  if (ball.runsOffBat === 4) {
    return `${overLabel} FOUR! Crisp boundary by ${ball.batter} off ${ball.bowler}.`;
  }
  if (ball.runsOffBat === 0) {
    return `${overLabel} Dot ball — tidy delivery from ${ball.bowler} to ${ball.batter}.`;
  }
  const unit = ball.runsOffBat === 1 ? "run" : "runs";
  return `${overLabel} ${ball.batter} takes ${ball.runsOffBat} ${unit} off ${ball.bowler}.`;
}

export class CommentaryService {
  constructor(
    private readonly aiProvider: AiProvider,
    private readonly matchRepo: MatchRepository,
    private readonly onCommentaryReady?: (params: {
      matchId: string;
      seq: number;
      commentary: string;
    }) => void | Promise<void>
  ) {}

  /**
   * Generates ONE line of commentary strictly from the single ball's data.
   * Falls back to a crisp deterministic template if AI is unconfigured, fails, or hits rate limit.
   */
  async generateOneLine(ball: BallDTO): Promise<string> {
    if (!this.aiProvider.isConfigured) {
      return formatTemplateCommentary(ball);
    }

    try {
      const ballFacts = {
        over: ball.over,
        ballInOver: ball.ballInOver,
        battingTeam: ball.battingTeam,
        bowlingTeam: ball.bowlingTeam,
        batter: ball.batter,
        bowler: ball.bowler,
        runsOffBat: ball.runsOffBat,
        extras: ball.extras,
        totalRuns: ball.totalRuns,
        extraType: ball.extraType,
        isLegal: ball.isLegal,
        isWicket: ball.isWicket,
        wicketType: ball.wicketType,
        dismissedBatter: ball.dismissedBatter,
      };

      const line = await this.aiProvider.generateText({
        systemPrompt:
          "You are a live cricket commentator. Write EXACTLY one punchy commentary line (max 140 chars) " +
          "using ONLY the provided single-ball JSON facts. Do NOT invent match totals, series history, " +
          "player stats, weather, or any fact not present in the JSON. No quotes, no hashtags.",
        userPrompt: JSON.stringify(ballFacts),
        maxTokens: 60,
        temperature: 0.5,
        timeoutMs: 4500,
      });

      const cleaned = line.replace(/\s+/g, " ").trim().slice(0, 200);
      return cleaned || formatTemplateCommentary(ball);
    } catch {
      return formatTemplateCommentary(ball);
    }
  }

  /**
   * Runs commentary generation, persists it to Ball.commentary, and broadcasts it.
   */
  async generateAndPublish(ball: BallDTO): Promise<string> {
    const commentary = await this.generateOneLine(ball);
    try {
      await this.matchRepo.updateBallCommentary(ball.id, commentary);
    } catch (err) {
      console.error(`Failed to persist commentary for ball seq=${ball.seq}:`, err);
    }
    if (this.onCommentaryReady) {
      await this.onCommentaryReady({
        matchId: ball.matchId,
        seq: ball.seq,
        commentary,
      });
    }
    return commentary;
  }

  /**
   * Fire-and-forget wrapper so ball broadcast is NEVER delayed by AI latency.
   */
  enqueue(ball: BallDTO): void {
    void this.generateAndPublish(ball).catch((err) => {
      console.error(`Async commentary job failed for ball seq=${ball.seq}:`, err);
    });
  }
}

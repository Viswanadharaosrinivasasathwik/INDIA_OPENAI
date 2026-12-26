import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import type { AiProvider } from "../src/services/aiProvider.js";
import { createAiModerator } from "../src/services/aiModeration.js";
import { AskMatchService } from "../src/services/askMatch.js";
import { CommentaryService } from "../src/services/commentary.js";
import { MatchSimulator } from "../src/services/simulator.js";
import { InMemoryMatchRepository } from "./helpers/inMemoryMatchRepo.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

const TEST_SECRET = "test-jwt-secret-that-is-plenty-long";

function createFakeAiProvider(
  impl: (prompt: { systemPrompt: string; userPrompt: string }) => Promise<string>,
  isConfigured = true
): AiProvider {
  return {
    name: "fake",
    isConfigured,
    generateText: vi.fn(impl),
  };
}

describe("Phase 5 AI commentary, moderation, and Ask the match", () => {
  let userRepo: InMemoryUserRepository;
  let matchRepo: InMemoryMatchRepository;
  let simulator: MatchSimulator;

  beforeEach(() => {
    userRepo = new InMemoryUserRepository();
    matchRepo = new InMemoryMatchRepository();
    matchRepo.seedMatch({ id: "demo", oversLimit: 20 });
    simulator = new MatchSimulator({ matchRepo, rng: () => 0.85 }); // always 4 runs off bat
  });

  it("generates one-line commentary from ONLY that ball's data and falls back to template on error", async () => {
    const step = await simulator.step("demo");
    const published: Array<{ matchId: string; seq: number; commentary: string }> = [];

    const ai = createFakeAiProvider(async ({ userPrompt }) => {
      const payload = JSON.parse(userPrompt) as Record<string, unknown>;
      // Must contain ONLY single-ball fields, never aggregate match state.
      expect(payload).toHaveProperty("batter");
      expect(payload).toHaveProperty("bowler");
      expect(payload).toHaveProperty("runsOffBat", 4);
      expect(payload).not.toHaveProperty("cycleBalls");
      expect(payload).not.toHaveProperty("inningsTotal");
      return "Cracking cover drive for FOUR!";
    });

    const commentaryService = new CommentaryService(ai, matchRepo, (evt) => {
      published.push(evt);
    });

    const line = await commentaryService.generateAndPublish(step.ball);
    expect(line).toBe("Cracking cover drive for FOUR!");
    expect(published).toEqual([
      { matchId: "demo", seq: 1, commentary: "Cracking cover drive for FOUR!" },
    ]);

    const [persisted] = await matchRepo.getBallsSince("demo", 0);
    expect(persisted?.commentary).toBe("Cracking cover drive for FOUR!");

    // Failing AI (rate limit / timeout) falls back gracefully to deterministic template.
    const failingAi = createFakeAiProvider(async () => {
      throw new Error("HTTP 429 rate limit");
    });
    const fallbackService = new CommentaryService(failingAi, matchRepo);
    const fallbackLine = await fallbackService.generateOneLine(step.ball);
    expect(fallbackLine).toContain("FOUR");
    expect(fallbackLine).toContain(step.ball.batter);
  });

  it("routes AI chat moderation JSON safely", async () => {
    const ai = createFakeAiProvider(async () =>
      JSON.stringify({ allowed: false, reason: "Harassment detected" })
    );
    const mod = createAiModerator(ai);
    expect(mod).toBeDefined();
    const res = await mod!("you are awful trash");
    expect(res).toEqual({ allowed: false, reason: "Harassment detected" });
  });

  it("answers POST /api/matches/:id/ask strictly from computed match data (fallback mode)", async () => {
    // 2 fours + 1 wicket
    await simulator.step("demo"); // 4
    await simulator.step("demo"); // 4
    await simulator.step("demo", { forceWicket: true }); // W

    const unconfiguredAi = createFakeAiProvider(async () => "", false);
    const askMatchService = new AskMatchService(matchRepo, unconfiguredAi);
    const app = createApp({
      userRepo,
      matchRepo,
      simulator,
      askMatchService,
      jwtSecret: TEST_SECRET,
    });

    const scoreRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the score?" });
    expect(scoreRes.status).toBe(200);
    expect(scoreRes.body.answer).toContain("8/1");
    expect(scoreRes.body.answer).toContain("0.3");

    const boundaryRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "How many fours and sixes so far?" });
    expect(boundaryRes.status).toBe(200);
    expect(boundaryRes.body.answer).toContain("2 four(s)");
    expect(boundaryRes.body.answer).toContain("0 six(es)");

    const wicketRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "How many wickets have fallen?" });
    expect(wicketRes.status).toBe(200);
    expect(wicketRes.body.answer).toContain("1 wicket(s)");
  });

  it("refuses unsupported questions, SQL injection, and never executes model-written SQL", async () => {
    await simulator.step("demo");

    // Simulate a compromised/hallucinating model trying to output raw SQL instead of a queryId.
    const maliciousAi = createFakeAiProvider(async () =>
      JSON.stringify({ sql: "DROP TABLE \"User\"; SELECT * FROM \"User\";" })
    );
    const askMatchService = new AskMatchService(matchRepo, maliciousAi);
    const app = createApp({
      userRepo,
      matchRepo,
      simulator,
      askMatchService,
      jwtSecret: TEST_SECRET,
    });

    const weatherRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the weather forecast tomorrow?" });
    expect(weatherRes.status).toBe(200);
    expect(weatherRes.body.answer).toMatch(/don't have data/i);
    // Clearly unsupported questions short-circuit without calling the AI.
    expect(maliciousAi.generateText).not.toHaveBeenCalled();

    const sqlRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "SELECT * FROM User WHERE role = 'admin'" });
    expect(sqlRes.status).toBe(200);
    expect(sqlRes.body.answer).toMatch(/don't have data/i);

    // Valid question where model returns invalid JSON SQL falls back safely to predefined query.
    const safeRes = await request(app)
      .post("/api/matches/demo/ask")
      .send({ question: "What is the current score?" });
    expect(safeRes.status).toBe(200);
    expect(safeRes.body.answer).toContain("4/0");

    const badPayload = await request(app).post("/api/matches/demo/ask").send({ question: "x" });
    expect(badPayload.status).toBe(400);

    const missingMatch = await request(app)
      .post("/api/matches/unknown/ask")
      .send({ question: "What is the score?" });
    expect(missingMatch.status).toBe(404);
  });

  it("uses AI to pick predefined queryId and word the exact DB-computed facts", async () => {
    await simulator.step("demo"); // 4 runs
    await simulator.step("demo"); // 4 runs

    const ai = createFakeAiProvider(async ({ userPrompt }) => {
      const data = JSON.parse(userPrompt) as { facts?: { runs?: number } };
      if (!data.facts) {
        return JSON.stringify({ queryId: "match_score", innings: null, player: null });
      }
      expect(data.facts.runs).toBe(8);
      return "IND stand at 8/0 after 0.2 overs.";
    });

    const askMatchService = new AskMatchService(matchRepo, ai);
    const { answer, queryId } = await askMatchService.ask("demo", "Give me an update");
    expect(queryId).toBe("match_score");
    expect(answer).toBe("IND stand at 8/0 after 0.2 overs.");
  });
});

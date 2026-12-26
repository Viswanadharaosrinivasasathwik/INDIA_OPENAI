import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { scorePredictionBucket } from "@krikbuzz/shared";
import { createApp } from "../src/app.js";
import { hashPassword, signAuthToken } from "../src/lib/auth.js";
import { MatchSimulator } from "../src/services/simulator.js";
import { PredictionService } from "../src/services/predictions.js";
import { InMemoryMatchRepository } from "./helpers/inMemoryMatchRepo.js";
import { InMemoryPredictionRepository } from "./helpers/inMemoryPredictionRepo.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

const TEST_SECRET = "test-jwt-secret-that-is-plenty-long";

describe("Predictions, locking, scoring, and leaderboard", () => {
  let userRepo: InMemoryUserRepository;
  let matchRepo: InMemoryMatchRepository;
  let predictionRepo: InMemoryPredictionRepository;
  let predictionService: PredictionService;
  let simulator: MatchSimulator;
  let app: ReturnType<typeof createApp>;
  let fanAToken: string;
  let fanBToken: string;
  let fanCToken: string;

  beforeEach(async () => {
    userRepo = new InMemoryUserRepository();
    matchRepo = new InMemoryMatchRepository();
    predictionRepo = new InMemoryPredictionRepository(userRepo);
    predictionService = new PredictionService(matchRepo, predictionRepo);

    matchRepo.seedMatch({ id: "demo", oversLimit: 2, currentInnings: 1 });

    simulator = new MatchSimulator({
      matchRepo,
      rng: () => 0.5, // legal 1-run single -> 6 runs per over ("6-10")
      onBallSaved: async ({ ball, inningsEnded, previousCycleId }) => {
        await predictionService.scoreOverIfComplete({
          matchId: ball.matchId,
          cycleId: previousCycleId,
          ball,
          inningsEnded,
        });
      },
    });

    const pwd = await hashPassword("password-123");
    const fanA = await userRepo.create({ email: "a@test.com", passwordHash: pwd, name: "Alice", role: "fan" });
    const fanB = await userRepo.create({ email: "b@test.com", passwordHash: pwd, name: "Bob", role: "fan" });
    const fanC = await userRepo.create({ email: "c@test.com", passwordHash: pwd, name: "Charlie", role: "fan" });

    fanAToken = signAuthToken(fanA, TEST_SECRET);
    fanBToken = signAuthToken(fanB, TEST_SECRET);
    fanCToken = signAuthToken(fanC, TEST_SECRET);

    app = createApp({
      userRepo,
      matchRepo,
      simulator,
      predictionService,
      jwtSecret: TEST_SECRET,
    });
  });

  it("scores exact (10), neighbouring (3), and non-neighbouring (0) buckets", () => {
    expect(scorePredictionBucket("0-5", 4)).toEqual({ points: 10, actualBucket: "0-5", outcome: "exact" });
    expect(scorePredictionBucket("6-10", 5)).toEqual({ points: 3, actualBucket: "0-5", outcome: "near" });
    expect(scorePredictionBucket("11+", 5)).toEqual({ points: 0, actualBucket: "0-5", outcome: "miss" });
    expect(scorePredictionBucket("6-10", 12)).toEqual({ points: 3, actualBucket: "11+", outcome: "near" });
    expect(scorePredictionBucket("11+", 11)).toEqual({ points: 10, actualBucket: "11+", outcome: "exact" });
  });

  it("enforces auth, prevents duplicate prediction per cycle/innings/over, and locks on first ball", async () => {
    const unauth = await request(app)
      .post("/api/matches/demo/predictions")
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(unauth.status).toBe(401);

    const badBucket = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 1, bucket: "20+" });
    expect(badBucket.status).toBe(400);

    const ok = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(ok.status).toBe(201);
    expect(ok.body.prediction).toMatchObject({ innings: 1, over: 1, bucket: "6-10", status: "pending" });

    // Duplicate for same user/cycle/innings/over rejected
    const dup = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 1, bucket: "0-5" });
    expect(dup.status).toBe(409);

    // First delivery of over 1 starts -> locks predictions for over 1 immediately!
    await simulator.step("demo");
    const locked = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanBToken}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(locked.status).toBe(409);

    // Over 2 has NOT started yet -> still open!
    const nextOverOk = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanBToken}`)
      .send({ innings: 1, over: 2, bucket: "6-10" });
    expect(nextOverOk.status).toBe(201);
  });

  it("scores predictions after the over finishes and updates the live leaderboard", async () => {
    // 6 legal 1-run singles = 6 runs total -> bucket "6-10"
    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanAToken}`)
      .send({ innings: 1, over: 1, bucket: "6-10" }); // exact: 10 pts

    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanBToken}`)
      .send({ innings: 1, over: 1, bucket: "0-5" }); // neighbour: 3 pts

    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanCToken}`)
      .send({ innings: 1, over: 1, bucket: "11+" }); // neighbour: 3 pts

    // 5 balls bowled: still pending
    for (let i = 0; i < 5; i++) {
      await simulator.step("demo");
    }
    const midBoard = await request(app).get("/api/matches/demo/leaderboard");
    expect(midBoard.body.leaderboard).toEqual([]);

    // 6th ball completes over 1 -> triggers scoring!
    await simulator.step("demo");

    const finalBoard = await request(app).get("/api/matches/demo/leaderboard");
    expect(finalBoard.status).toBe(200);
    expect(finalBoard.body.leaderboard).toMatchObject([
      { rank: 1, name: "Alice", points: 10, correctCount: 1, nearCount: 0 },
      { rank: 2, name: "Bob", points: 3, correctCount: 0, nearCount: 1 },
      { rank: 3, name: "Charlie", points: 3, correctCount: 0, nearCount: 1 },
    ]);
  });
});

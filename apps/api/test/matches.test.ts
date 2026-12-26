import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword, signAuthToken } from "../src/lib/auth.js";
import { MatchSimulator } from "../src/services/simulator.js";
import { InMemoryMatchRepository } from "./helpers/inMemoryMatchRepo.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

const TEST_SECRET = "test-jwt-secret-that-is-plenty-long";

describe("Matches, balls, and simulate API contract", () => {
  let userRepo: InMemoryUserRepository;
  let matchRepo: InMemoryMatchRepository;
  let simulator: MatchSimulator;
  let fanToken: string;
  let adminToken: string;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    userRepo = new InMemoryUserRepository();
    matchRepo = new InMemoryMatchRepository();
    matchRepo.seedMatch({ id: "demo", oversLimit: 20 });

    simulator = new MatchSimulator({
      matchRepo,
      intervalMs: 2500,
      rng: () => 0.85, // deterministic 4 runs off bat
    });

    const fan = await userRepo.create({
      email: "fan@krikbuzz.test",
      passwordHash: await hashPassword("password-123"),
      name: "Fan",
      role: "fan",
    });
    const admin = await userRepo.create({
      email: "admin@krikbuzz.test",
      passwordHash: await hashPassword("password-123"),
      name: "Admin",
      role: "admin",
    });
    fanToken = signAuthToken(fan, TEST_SECRET);
    adminToken = signAuthToken(admin, TEST_SECRET);

    app = createApp({
      userRepo,
      matchRepo,
      simulator,
      jwtSecret: TEST_SECRET,
    });
  });

  it("lists matches with live score summary via GET /api/matches", async () => {
    const res = await request(app).get("/api/matches");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.matches)).toBe(true);
    expect(res.body.matches[0]).toMatchObject({
      id: "demo",
      teamA: "IND",
      teamB: "AUS",
      score: {
        runs: 0,
        wickets: 0,
        overs: "0.0",
        runRate: 0,
      },
    });
  });

  it("enforces admin-only access on POST /api/matches/:id/simulate", async () => {
    const unauth = await request(app).post("/api/matches/demo/simulate");
    expect(unauth.status).toBe(401);

    const asFan = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${fanToken}`);
    expect(asFan.status).toBe(403);

    const asAdmin = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "step" });

    expect(asAdmin.status).toBe(201);
    expect(asAdmin.body.ball).toMatchObject({
      matchId: "demo",
      seq: 1,
      totalRuns: 4,
      isLegal: true,
    });
    expect(asAdmin.body.score).toMatchObject({
      runs: 4,
      wickets: 0,
      overs: "0.1",
      runRate: 24,
    });
  });

  it("returns balls strictly after since via GET /api/matches/:id/balls?since=<seq>", async () => {
    for (let i = 0; i < 4; i++) {
      await simulator.step("demo");
    }

    const allRes = await request(app).get("/api/matches/demo/balls");
    expect(allRes.status).toBe(200);
    expect(allRes.body.balls.map((b: { seq: number }) => b.seq)).toEqual([1, 2, 3, 4]);

    const sinceRes = await request(app).get("/api/matches/demo/balls?since=2");
    expect(sinceRes.status).toBe(200);
    expect(sinceRes.body.balls.map((b: { seq: number }) => b.seq)).toEqual([3, 4]);

    const badSince = await request(app).get("/api/matches/demo/balls?since=-1");
    expect(badSince.status).toBe(400);

    const missingMatch = await request(app).get("/api/matches/nope/balls?since=0");
    expect(missingMatch.status).toBe(404);
  });
});

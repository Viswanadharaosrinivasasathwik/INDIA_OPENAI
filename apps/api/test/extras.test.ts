import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword, signAuthToken } from "../src/lib/auth.js";
import type { AiProvider } from "../src/services/aiProvider.js";
import { CatchUpService } from "../src/services/catchUp.js";
import {
  InningsSummaryService,
  type InningsSummaryDTO,
  type InningsSummaryRepository,
} from "../src/services/inningsSummary.js";
import { MatchSimulator } from "../src/services/simulator.js";
import { InMemoryMatchRepository } from "./helpers/inMemoryMatchRepo.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

const TEST_SECRET = "test-jwt-secret-that-is-plenty-long";

class InMemorySummaryRepo implements InningsSummaryRepository {
  private readonly rows: InningsSummaryDTO[] = [];

  async save(input: {
    matchId: string;
    cycleId: string;
    innings: number;
    summary: string;
    highlights: string[];
  }): Promise<InningsSummaryDTO> {
    const dto: InningsSummaryDTO = { ...input, createdAt: new Date().toISOString() };
    this.rows.unshift(dto);
    return dto;
  }

  async listByMatch(matchId: string, limit = 10): Promise<InningsSummaryDTO[]> {
    return this.rows.filter((r) => r.matchId === matchId).slice(0, limit);
  }
}

describe("Phase 7 extras: innings summary, catch-up, and admin stats", () => {
  let userRepo: InMemoryUserRepository;
  let matchRepo: InMemoryMatchRepository;
  let summaryRepo: InMemorySummaryRepo;
  let simulator: MatchSimulator;
  let fanToken: string;
  let adminToken: string;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    userRepo = new InMemoryUserRepository();
    matchRepo = new InMemoryMatchRepository();
    summaryRepo = new InMemorySummaryRepo();
    matchRepo.seedMatch({ id: "demo", oversLimit: 1 });
    simulator = new MatchSimulator({ matchRepo, rng: () => 0.85 }); // 4 runs

    const pwd = await hashPassword("password-123");
    const fan = await userRepo.create({ email: "fan@t.com", passwordHash: pwd, name: "Fan", role: "fan" });
    const admin = await userRepo.create({ email: "adm@t.com", passwordHash: pwd, name: "Admin", role: "admin" });
    fanToken = signAuthToken(fan, TEST_SECRET);
    adminToken = signAuthToken(admin, TEST_SECRET);

    const fakeAi: AiProvider = {
      name: "fake",
      isConfigured: false,
      generateText: vi.fn(),
    };

    app = createApp({
      userRepo,
      matchRepo,
      simulator,
      catchUpService: new CatchUpService(matchRepo, fakeAi),
      summaryRepo,
      getWsStats: () => ({
        totalClients: 12,
        clientsByMatch: { demo: 10 },
        avgDeliveryLatencyMs: 14.5,
        maxDeliveryLatencyMs: 32.1,
      }),
      jwtSecret: TEST_SECRET,
    });
  });

  it("returns grounded 'What did I miss?' summary since seq", async () => {
    await simulator.step("demo"); // 4
    await simulator.step("demo"); // 4
    await simulator.step("demo", { forceWicket: true }); // W

    const res = await request(app).get("/api/matches/demo/catchup?since=1");
    expect(res.status).toBe(200);
    expect(res.body.ballsCount).toBe(2);
    expect(res.body.stats).toMatchObject({
      runs: 4,
      wickets: 1,
      fours: 1,
      sixes: 0,
    });
    expect(res.body.summary).toContain("4 runs");
    expect(res.body.summary).toContain("1 wicket");

    const upToDate = await request(app).get("/api/matches/demo/catchup?since=3");
    expect(upToDate.status).toBe(200);
    expect(upToDate.body.ballsCount).toBe(0);
  });

  it("generates and persists an innings summary with exactly 3 highlights", async () => {
    for (let i = 0; i < 6; i++) {
      await simulator.step("demo");
    }
    const balls = await matchRepo.getBallsSince("demo", 0);
    const match = (await matchRepo.findMatchById("demo"))!;

    const fakeAi: AiProvider = {
      name: "fake",
      isConfigured: true,
      generateText: vi.fn(async () =>
        JSON.stringify({
          summary: "IND powered to 24/0 in 1.0 overs.",
          highlights: [
            "Six boundaries came off the bat.",
            "No wickets were lost in the innings.",
            "Run rate finished at 24.00.",
          ],
        })
      ),
    };

    const service = new InningsSummaryService(fakeAi, summaryRepo);
    const created = await service.generate({
      matchId: "demo",
      cycleId: match.currentCycleId,
      innings: 1,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      oversLimit: 1,
      inningsBalls: balls,
    });

    expect(created.highlights).toHaveLength(3);
    expect(created.summary).toContain("24/0");

    const listRes = await request(app).get("/api/matches/demo/summaries");
    expect(listRes.status).toBe(200);
    expect(listRes.body.summaries).toHaveLength(1);
  });

  it("protects GET /api/matches/:id/admin/stats for admin role only", async () => {
    const unauth = await request(app).get("/api/matches/demo/admin/stats");
    expect(unauth.status).toBe(401);

    const asFan = await request(app)
      .get("/api/matches/demo/admin/stats")
      .set("Authorization", `Bearer ${fanToken}`);
    expect(asFan.status).toBe(403);

    const asAdmin = await request(app)
      .get("/api/matches/demo/admin/stats")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body).toMatchObject({
      matchId: "demo",
      connectedFans: 10,
      avgDeliveryLatencyMs: 14.5,
      maxDeliveryLatencyMs: 32.1,
    });
  });
});

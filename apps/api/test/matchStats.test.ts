import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { InMemoryMatchRepository } from "./helpers/inMemoryMatchRepo.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

describe("Match stats contract", () => {
  it("returns Playing XI, batting/bowling scorecard and win projection", async () => {
    const matchRepo = new InMemoryMatchRepository();
    const match = matchRepo.seedMatch({ id: "demo" });
    const common = {
      matchId: "demo",
      cycleId: match.currentCycleId,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      batter: "R. Sharma",
      bowler: "M. Starc",
      extraType: "none" as const,
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedBatter: null,
      commentary: null,
    };

    await matchRepo.appendBallAndUpdateMatch({
      ...common,
      innings: 1,
      over: 1,
      ballInOver: 1,
      runsOffBat: 4,
      extras: 0,
      totalRuns: 4,
    });
    await matchRepo.appendBallAndUpdateMatch({
      ...common,
      innings: 1,
      over: 1,
      ballInOver: 2,
      runsOffBat: 0,
      extras: 0,
      totalRuns: 0,
      isWicket: true,
      wicketType: "bowled",
      dismissedBatter: "R. Sharma",
    });

    const app = createApp({
      userRepo: new InMemoryUserRepository(),
      matchRepo,
      jwtSecret: "test-jwt-secret-that-is-plenty-long",
    });

    const response = await request(app).get("/api/matches/demo/stats").expect(200);
    const stats = response.body.stats;

    expect(stats.teams.map((team: { team: string }) => team.team)).toEqual(["IND", "AUS"]);
    expect(stats.teams[0].playingXI).toHaveLength(11);
    expect(stats.innings[0]).toMatchObject({
      battingTeam: "IND",
      bowlingTeam: "AUS",
      runs: 4,
      wickets: 1,
      overs: "0.2",
    });
    expect(stats.innings[0].batting[0]).toMatchObject({
      name: "R. Sharma",
      runs: 4,
      balls: 2,
      fours: 1,
      dismissed: true,
    });
    expect(stats.innings[0].bowling[0]).toMatchObject({
      name: "M. Starc",
      overs: "0.2",
      runs: 4,
      wickets: 1,
    });
    expect(stats.winPrediction.predictedTeam).toBe("IND");
    expect(stats.result).toContain("IND");
  });
});

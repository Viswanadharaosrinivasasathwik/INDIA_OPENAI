import { describe, expect, it, vi } from "vitest";
import { MatchSimulator } from "../src/services/simulator.js";
import { InMemoryMatchRepository } from "./helpers/inMemoryMatchRepo.js";

describe("MatchSimulator", () => {
  it("loops innings 1 -> innings 2 -> new cycleId while seq never resets", async () => {
    const matchRepo = new InMemoryMatchRepository();
    const initialCycleId = "cycle-initial";
    matchRepo.seedMatch({
      id: "demo",
      oversLimit: 1,
      currentInnings: 1,
      currentCycleId: initialCycleId,
      lastSeq: 0,
    });

    // rng = 0.5 always yields a legal 1-run single.
    const savedSeqs: number[] = [];
    const onBallSaved = vi.fn(async (event) => {
      // Persist-before-broadcast guarantee: ball must already be readable from the DB.
      const fromDb = await matchRepo.getBallsSince("demo", event.ball.seq - 1);
      expect(fromDb.length).toBeGreaterThanOrEqual(1);
      expect(fromDb[0]?.seq).toBe(event.ball.seq);
      savedSeqs.push(event.ball.seq);
    });

    const simulator = new MatchSimulator({
      matchRepo,
      intervalMs: 2500,
      rng: () => 0.5,
      onBallSaved,
    });

    // Bowl 6 legal singles in innings 1 (ends innings 1 with 6/0 in 1.0 overs)
    for (let i = 1; i <= 6; i++) {
      const res = await simulator.step("demo");
      expect(res.ball.seq).toBe(i);
      expect(res.ball.innings).toBe(1);
      expect(res.ball.cycleId).toBe(initialCycleId);
      expect(res.inningsEnded).toBe(i === 6);
      expect(res.cycleEnded).toBe(false);
    }

    const afterInnings1 = await matchRepo.findMatchById("demo");
    expect(afterInnings1?.currentInnings).toBe(2);
    expect(afterInnings1?.currentCycleId).toBe(initialCycleId);

    // Bowl 6 legal singles in innings 2 (scores 6, target is 7 -> completes innings 2 at 1.0 overs and loops)
    for (let i = 7; i <= 12; i++) {
      const res = await simulator.step("demo");
      expect(res.ball.seq).toBe(i);
      expect(res.ball.innings).toBe(2);
      expect(res.ball.cycleId).toBe(initialCycleId);
      expect(res.inningsEnded).toBe(i === 12);
      expect(res.cycleEnded).toBe(i === 12);
    }

    const afterLoop = await matchRepo.findMatchById("demo");
    expect(afterLoop?.currentInnings).toBe(1);
    expect(afterLoop?.currentCycleId).not.toBe(initialCycleId);
    expect(afterLoop?.lastSeq).toBe(12);

    // Next ball starts the new cycle in innings 1, with seq = 13 (never resets!)
    const firstBallNewCycle = await simulator.step("demo");
    expect(firstBallNewCycle.ball.seq).toBe(13);
    expect(firstBallNewCycle.ball.innings).toBe(1);
    expect(firstBallNewCycle.ball.cycleId).toBe(afterLoop?.currentCycleId);

    expect(savedSeqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(onBallSaved).toHaveBeenCalledTimes(13);
  });

  it("supports forced wicket deliveries and tracks pause/resume status", async () => {
    const matchRepo = new InMemoryMatchRepository();
    matchRepo.seedMatch({ id: "demo", oversLimit: 20 });

    const simulator = new MatchSimulator({
      matchRepo,
      intervalMs: 2500,
      rng: () => 0.5,
    });

    const wicketStep = await simulator.step("demo", { forceWicket: true });
    expect(wicketStep.ball.isWicket).toBe(true);
    expect(wicketStep.ball.dismissedBatter).toBe(wicketStep.ball.batter);
    expect(wicketStep.score.wickets).toBe(1);
    expect(wicketStep.score.overs).toBe("0.1");

    const paused = await simulator.pause("demo");
    expect(paused.paused).toBe(true);
    expect((await matchRepo.findMatchById("demo"))?.isSimPaused).toBe(true);

    const resumed = await simulator.resume("demo");
    expect(resumed.paused).toBe(false);
    expect(resumed.running).toBe(true);
    expect((await matchRepo.findMatchById("demo"))?.isSimPaused).toBe(false);

    simulator.stopAll();
    expect(simulator.getStatus("demo").running).toBe(false);
  });
});

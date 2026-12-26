import { describe, expect, it } from "vitest";
import {
  calculateRunRate,
  computeInningsScore,
  computeMatchScore,
  formatOvers,
  getNextDeliverySlot,
  isLegalDelivery,
  type BallDTO,
} from "@krikbuzz/shared";

function makeBall(overrides: Partial<BallDTO> & { seq: number }): BallDTO {
  const extraType = overrides.extraType ?? "none";
  const runsOffBat = overrides.runsOffBat ?? 0;
  const extras = overrides.extras ?? (extraType === "wide" || extraType === "noball" ? 1 : 0);
  return {
    id: `ball-${overrides.seq}`,
    matchId: "demo",
    cycleId: "cycle-1",
    seq: overrides.seq,
    innings: overrides.innings ?? 1,
    over: overrides.over ?? 1,
    ballInOver: overrides.ballInOver ?? 1,
    battingTeam: overrides.battingTeam ?? "IND",
    bowlingTeam: overrides.bowlingTeam ?? "AUS",
    batter: overrides.batter ?? "R. Sharma",
    bowler: overrides.bowler ?? "M. Starc",
    runsOffBat,
    extras,
    totalRuns: overrides.totalRuns ?? runsOffBat + extras,
    extraType,
    isLegal: overrides.isLegal ?? isLegalDelivery(extraType),
    isWicket: overrides.isWicket ?? false,
    wicketType: overrides.wicketType ?? null,
    dismissedBatter: overrides.dismissedBatter ?? null,
    commentary: overrides.commentary ?? null,
    createdAt: overrides.createdAt ?? new Date().toISOString(),
  };
}

describe("Cricket scoring rules", () => {
  it("formats overs and run rate correctly", () => {
    expect(formatOvers(0)).toBe("0.0");
    expect(formatOvers(5)).toBe("0.5");
    expect(formatOvers(6)).toBe("1.0");
    expect(formatOvers(14)).toBe("2.2");

    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(10, 6)).toBe(10);
    expect(calculateRunRate(15, 9)).toBe(10);
    expect(calculateRunRate(7, 4)).toBe(10.5);
  });

  it("maps legal balls to 1-indexed over and ball slots", () => {
    expect(getNextDeliverySlot(0)).toEqual({ over: 1, ballInOver: 1 });
    expect(getNextDeliverySlot(5)).toEqual({ over: 1, ballInOver: 6 });
    expect(getNextDeliverySlot(6)).toEqual({ over: 2, ballInOver: 1 });
  });

  it("treats wides and no-balls as runs but NOT legal balls", () => {
    const balls: BallDTO[] = [
      makeBall({ seq: 1, runsOffBat: 4 }), // legal 0.1
      makeBall({ seq: 2, extraType: "wide", extras: 1 }), // NOT legal, +1
      makeBall({ seq: 3, extraType: "noball", runsOffBat: 4, extras: 1 }), // NOT legal, +5
      makeBall({ seq: 4, runsOffBat: 1 }), // legal 0.2
      makeBall({ seq: 5, isWicket: true, wicketType: "bowled" }), // legal 0.3, wicket
    ];

    const score = computeInningsScore({
      balls,
      innings: 1,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      oversLimit: 20,
    });

    expect(score.runs).toBe(11);
    expect(score.wickets).toBe(1);
    expect(score.legalBalls).toBe(3);
    expect(score.overs).toBe("0.3");
    expect(score.extras).toBe(2);
    expect(score.wides).toBe(1);
    expect(score.noBalls).toBe(1);
    expect(score.runRate).toBe(22); // 11 runs in 0.5 overs = 22.00
    expect(score.isComplete).toBe(false);
  });

  it("completes innings on overs limit, 10 wickets, or chase target", () => {
    const oneOverBalls = Array.from({ length: 6 }, (_, i) =>
      makeBall({ seq: i + 1, runsOffBat: 2, ballInOver: i + 1 })
    );

    const completeByOvers = computeInningsScore({
      balls: oneOverBalls,
      innings: 1,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      oversLimit: 1,
    });
    expect(completeByOvers.isComplete).toBe(true);
    expect(completeByOvers.overs).toBe("1.0");
    expect(completeByOvers.runs).toBe(12);

    const chased = computeMatchScore({
      matchId: "demo",
      cycleId: "cycle-1",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 1,
      currentInnings: 2,
      lastSeq: 9,
      cycleBalls: [
        ...oneOverBalls,
        makeBall({ seq: 7, innings: 2, battingTeam: "AUS", bowlingTeam: "IND", runsOffBat: 6 }),
        makeBall({ seq: 8, innings: 2, battingTeam: "AUS", bowlingTeam: "IND", runsOffBat: 6 }),
        makeBall({ seq: 9, innings: 2, battingTeam: "AUS", bowlingTeam: "IND", runsOffBat: 1 }),
      ],
    });

    expect(chased.target).toBe(13);
    expect(chased.runs).toBe(13);
    expect(chased.overs).toBe("0.3");
    expect(chased.innings[1]?.isComplete).toBe(true);
    expect(chased.innings[1]?.requiredRuns).toBe(0);
  });
});

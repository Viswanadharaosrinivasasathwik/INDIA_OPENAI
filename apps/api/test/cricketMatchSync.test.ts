import type { PrismaClient } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CricketMatchSyncService } from "../src/services/cricketMatchSync.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CricketMatchSyncService", () => {
  it("maps live provider matches into the local match model", async () => {
    const upsert = vi.fn().mockResolvedValue({});
    const db = {
      match: { upsert },
    } as unknown as PrismaClient;
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            id: "provider-match-1",
            name: "India vs Australia",
            status: "India need 20 runs",
            venue: "Wankhede",
            dateTimeGMT: "2026-12-26T10:00:00Z",
            teams: ["IND", "AUS"],
            matchStarted: true,
            matchEnded: false,
            score: [{ inning: "IND Inning 1", r: 180, w: 4, o: "18.2" }],
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const service = new CricketMatchSyncService(db, {
      apiKey: "test-key",
      apiUrl: "https://provider.example/currentMatches",
    });
    await expect(service.syncNow()).resolves.toBe(1);

    expect(fetchMock).toHaveBeenCalledOnce();
    const requestedUrl = fetchMock.mock.calls[0]?.[0] as URL;
    expect(requestedUrl.searchParams.get("apikey")).toBe("test-key");
    expect(upsert).toHaveBeenCalledOnce();
    expect(upsert.mock.calls[0]?.[0]).toMatchObject({
      where: { externalId: "provider-match-1" },
      create: {
        id: "provider-match-1",
        title: "India vs Australia",
        status: "live",
        externalStatus: "India need 20 runs",
        externalScore: [{ inning: "IND Inning 1", r: 180, w: 4, o: "18.2" }],
      },
    });
  });
});

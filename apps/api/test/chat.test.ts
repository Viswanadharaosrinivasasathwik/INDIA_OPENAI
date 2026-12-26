import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessageDTO } from "@krikbuzz/shared";
import { createApp } from "../src/app.js";
import { hashPassword, signAuthToken } from "../src/lib/auth.js";
import { ModerationService } from "../src/services/moderation.js";
import { SlidingWindowRateLimiter } from "../src/services/rateLimiter.js";
import { InMemoryChatRepository } from "./helpers/inMemoryChatRepo.js";
import { InMemoryMatchRepository } from "./helpers/inMemoryMatchRepo.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

const TEST_SECRET = "test-jwt-secret-that-is-plenty-long";

describe("Chat, rate limiting, and moderation", () => {
  let userRepo: InMemoryUserRepository;
  let matchRepo: InMemoryMatchRepository;
  let chatRepo: InMemoryChatRepository;
  let moderationService: ModerationService;
  let currentTime: number;
  let rateLimiter: SlidingWindowRateLimiter;
  let broadcastEvents: ChatMessageDTO[];
  let app: ReturnType<typeof createApp>;
  let fanToken: string;
  let otherFanToken: string;

  beforeEach(async () => {
    currentTime = 1_700_000_000_000;
    userRepo = new InMemoryUserRepository();
    matchRepo = new InMemoryMatchRepository();
    chatRepo = new InMemoryChatRepository(userRepo);
    moderationService = new ModerationService();
    rateLimiter = new SlidingWindowRateLimiter(5, 10_000, () => currentTime);
    broadcastEvents = [];

    matchRepo.seedMatch({ id: "demo" });

    const pwd = await hashPassword("password-123");
    const fan = await userRepo.create({ email: "fan@test.com", passwordHash: pwd, name: "Fan One", role: "fan" });
    const other = await userRepo.create({ email: "other@test.com", passwordHash: pwd, name: "Fan Two", role: "fan" });
    fanToken = signAuthToken(fan, TEST_SECRET);
    otherFanToken = signAuthToken(other, TEST_SECRET);

    app = createApp({
      userRepo,
      matchRepo,
      chatRepo,
      chatRateLimiter: rateLimiter,
      moderationService,
      onChatMessageAccepted: (msg) => {
        broadcastEvents.push(msg);
      },
      jwtSecret: TEST_SECRET,
    });
  });

  it("posts clean messages, broadcasts them, and serves history via GET /chat", async () => {
    const unauth = await request(app).post("/api/matches/demo/chat").send({ text: "Hello!" });
    expect(unauth.status).toBe(401);

    const res = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "What a class shot across the grass!" });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({
      matchId: "demo",
      userName: "Fan One",
      text: "What a class shot across the grass!",
    });
    expect(broadcastEvents).toHaveLength(1);

    const history = await request(app).get("/api/matches/demo/chat");
    expect(history.status).toBe(200);
    expect(history.body.messages).toHaveLength(1);
  });

  it("enforces 5 messages per 10 seconds per user (429)", async () => {
    for (let i = 1; i <= 5; i++) {
      const ok = await request(app)
        .post("/api/matches/demo/chat")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ text: `Cheer ${i}!` });
      expect(ok.status).toBe(201);
    }

    // 6th message within 10s -> 429
    const blocked = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Cheer 6!" });
    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBeTruthy();

    // Another user is unaffected
    const otherRes = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${otherFanToken}`)
      .send({ text: "Go India!" });
    expect(otherRes.status).toBe(201);

    // After 10s window elapses, original user can chat again
    currentTime += 10_001;
    const afterWindow = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Back after cooldown!" });
    expect(afterWindow.status).toBe(201);
  });

  it("blocks abusive messages with 422 via word-list fallback and hides them from history", async () => {
    const res = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "You are a total 1d10t" });

    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      error: "Message blocked by moderation",
      source: "wordlist",
    });
    expect(broadcastEvents).toHaveLength(0);

    const history = await request(app).get("/api/matches/demo/chat");
    expect(history.body.messages).toEqual([]);
  });

  it("falls back to word-list when AI moderation throws or fails", async () => {
    const failingAi = vi.fn().mockRejectedValue(new Error("AI rate limit"));
    moderationService.setAiModerator(failingAi);

    const blocked = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Stop being stupid" });

    expect(failingAi).toHaveBeenCalledTimes(1);
    expect(blocked.status).toBe(422);
    expect(blocked.body.source).toBe("wordlist");

    const allowed = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Brilliant yorker!" });
    expect(allowed.status).toBe(201);
  });
});

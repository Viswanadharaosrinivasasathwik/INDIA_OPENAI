import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

const TEST_SECRET = "test-jwt-secret-that-is-plenty-long";

describe("GET /api/health", () => {
  it("returns exact contract shape { status: 'ok' }", async () => {
    const app = createApp({
      userRepo: new InMemoryUserRepository(),
      jwtSecret: TEST_SECRET,
    });

    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("returns 404 JSON for unknown routes", async () => {
    const app = createApp({
      userRepo: new InMemoryUserRepository(),
      jwtSecret: TEST_SECRET,
    });

    const res = await request(app).get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty("error");
  });
});

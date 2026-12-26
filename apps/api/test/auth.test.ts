import request from "supertest";
import express from "express";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword, signAuthToken } from "../src/lib/auth.js";
import { createRequireAuth, requireRole } from "../src/middleware/auth.js";
import { InMemoryUserRepository } from "./helpers/inMemoryUserRepo.js";

const TEST_SECRET = "test-jwt-secret-that-is-plenty-long";

describe("Auth API contract & role enforcement", () => {
  let userRepo: InMemoryUserRepository;
  let app: express.Express;

  beforeEach(() => {
    userRepo = new InMemoryUserRepository();
    app = createApp({ userRepo, jwtSecret: TEST_SECRET });
  });

  it("signs up a new fan, hashes the password, and never returns passwordHash", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      email: "Fan@Example.com",
      password: "strong-password-123",
      name: "Virat Fan",
      // Attempted privilege escalation should be ignored by the server
      role: "admin",
    });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("token");
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user).toMatchObject({
      email: "fan@example.com",
      name: "Virat Fan",
      role: "fan",
    });
    expect(res.body.user).not.toHaveProperty("passwordHash");
    expect(res.body.user).not.toHaveProperty("password");

    const stored = await userRepo.findByEmail("fan@example.com");
    expect(stored).not.toBeNull();
    expect(stored?.passwordHash).not.toBe("strong-password-123");
    expect(stored?.passwordHash.startsWith("$2")).toBe(true);
    expect(stored?.role).toBe("fan");
  });

  it("rejects duplicate email signup with 409", async () => {
    await request(app).post("/api/auth/signup").send({
      email: "dup@example.com",
      password: "password-123",
      name: "First User",
    });

    const dup = await request(app).post("/api/auth/signup").send({
      email: "DUP@example.com",
      password: "password-456",
      name: "Second User",
    });

    expect(dup.status).toBe(409);
    expect(dup.body).toHaveProperty("error");
  });

  it("validates signup payload and returns 400 on bad input", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      email: "not-an-email",
      password: "short",
      name: "A",
    });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
    expect(res.body).toHaveProperty("details");
  });

  it("logs in an existing user with correct credentials", async () => {
    await request(app).post("/api/auth/signup").send({
      email: "login@example.com",
      password: "correct-horse-battery",
      name: "Rohit Fan",
    });

    const res = await request(app).post("/api/auth/login").send({
      email: "LOGIN@example.com",
      password: "correct-horse-battery",
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toMatchObject({
      email: "login@example.com",
      name: "Rohit Fan",
      role: "fan",
    });
    expect(res.body.user).not.toHaveProperty("passwordHash");
  });

  it("rejects invalid login password or unknown email with 401", async () => {
    await request(app).post("/api/auth/signup").send({
      email: "real@example.com",
      password: "real-password-123",
      name: "Real User",
    });

    const wrongPwd = await request(app).post("/api/auth/login").send({
      email: "real@example.com",
      password: "wrong-password",
    });
    expect(wrongPwd.status).toBe(401);

    const unknownEmail = await request(app).post("/api/auth/login").send({
      email: "nobody@example.com",
      password: "real-password-123",
    });
    expect(unknownEmail.status).toBe(401);
  });

  it("protects /api/auth/me with Bearer token verification", async () => {
    const noHeader = await request(app).get("/api/auth/me");
    expect(noHeader.status).toBe(401);

    const badToken = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer not-a-real-token");
    expect(badToken.status).toBe(401);

    const signup = await request(app).post("/api/auth/signup").send({
      email: "me@example.com",
      password: "secure-password-123",
      name: "Me User",
    });

    const ok = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${signup.body.token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({
      email: "me@example.com",
      name: "Me User",
      role: "fan",
    });
  });

  it("enforces fan vs admin roles on the server", async () => {
    const adminApp = express();
    const requireAuth = createRequireAuth(TEST_SECRET);
    adminApp.post("/admin-only", requireAuth, requireRole("admin"), (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const fanUser = await userRepo.create({
      email: "fan2@example.com",
      passwordHash: await hashPassword("password-123"),
      name: "Fan Two",
      role: "fan",
    });
    const adminUser = await userRepo.create({
      email: "admin@example.com",
      passwordHash: await hashPassword("admin-password-123"),
      name: "Admin",
      role: "admin",
    });

    const fanToken = signAuthToken(fanUser, TEST_SECRET);
    const adminToken = signAuthToken(adminUser, TEST_SECRET);

    const unauthRes = await request(adminApp).post("/admin-only");
    expect(unauthRes.status).toBe(401);

    const fanRes = await request(adminApp)
      .post("/admin-only")
      .set("Authorization", `Bearer ${fanToken}`);
    expect(fanRes.status).toBe(403);

    const adminRes = await request(adminApp)
      .post("/admin-only")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body).toEqual({ ok: true });
  });
});

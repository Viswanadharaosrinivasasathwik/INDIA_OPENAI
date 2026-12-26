import { Router } from "express";
import { loginSchema, signupSchema, type AuthResponse } from "@krikbuzz/shared";
import { hashPassword, signAuthToken, verifyPassword } from "../lib/auth.js";
import { toPublicUser, type UserRepository } from "../repositories/userRepo.js";
import { createRequireAuth, type AuthenticatedRequest } from "../middleware/auth.js";

export interface AuthRouterOptions {
  userRepo: UserRepository;
  jwtSecret: string;
  jwtExpiresIn?: string;
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

export function createAuthRouter({
  userRepo,
  jwtSecret,
  jwtExpiresIn = "7d",
}: AuthRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(jwtSecret);

  router.post("/signup", async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid signup payload",
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const { email, password, name } = parsed.data;
      const existing = await userRepo.findByEmail(email);
      if (existing) {
        res.status(409).json({ error: "An account with this email already exists" });
        return;
      }

      const passwordHash = await hashPassword(password);
      // Always enforce role "fan" on public signup; ignore any client-supplied role.
      const created = await userRepo.create({
        email,
        passwordHash,
        name,
        role: "fan",
      });

      const user = toPublicUser(created);
      const token = signAuthToken(user, jwtSecret, jwtExpiresIn);
      const body: AuthResponse = { token, user };
      res.status(201).json(body);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({ error: "An account with this email already exists" });
        return;
      }
      next(err);
    }
  });

  router.post("/login", async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid login payload",
          details: parsed.error.flatten().fieldErrors,
        });
        return;
      }

      const { email, password } = parsed.data;
      const existing = await userRepo.findByEmail(email);
      if (!existing) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const valid = await verifyPassword(password, existing.passwordHash);
      if (!valid) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const user = toPublicUser(existing);
      const token = signAuthToken(user, jwtSecret, jwtExpiresIn);
      const body: AuthResponse = { token, user };
      res.status(200).json(body);
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.user?.sub;
      if (!userId) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      const existing = await userRepo.findById(userId);
      if (!existing) {
        res.status(401).json({ error: "User no longer exists" });
        return;
      }
      res.status(200).json({ user: toPublicUser(existing) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

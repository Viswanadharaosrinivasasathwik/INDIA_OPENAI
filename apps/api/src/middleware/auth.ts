import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { UserRole } from "@krikbuzz/shared";
import { verifyAuthToken, type AuthTokenPayload } from "../lib/auth.js";

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
}

export function createRequireAuth(jwtSecret: string): RequestHandler {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Missing or invalid Authorization header" });
      return;
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      res.status(401).json({ error: "Missing bearer token" });
      return;
    }

    try {
      req.user = verifyAuthToken(token, jwtSecret);
      next();
    } catch {
      res.status(401).json({ error: "Invalid or expired token" });
    }
  };
}

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: "Forbidden: insufficient role" });
      return;
    }
    next();
  };
}

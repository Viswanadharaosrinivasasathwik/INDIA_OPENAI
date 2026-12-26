import { Router } from "express";
import type { HealthResponse } from "@krikbuzz/shared";

export function createHealthRouter(): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    const body: HealthResponse = { status: "ok" };
    res.status(200).json(body);
  });

  return router;
}

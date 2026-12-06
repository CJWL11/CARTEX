/**
 * health.ts: a tiny "are you alive?" endpoint.
 *
 * Docker calls this every 30 seconds (see docker-compose.yml). If it stops
 * answering, Docker marks the container unhealthy and restarts it.
 * It deliberately reveals nothing about versions or internals.
 */
import { Router } from "express";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  res.json({ status: "ok" });
});

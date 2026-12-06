/**
 * errors.ts: the "catch-all" safety net.
 *
 * Any error thrown anywhere in a route ends up here (Express 5 forwards
 * errors from async handlers automatically). We:
 *   - log the full details SERVER-side (for us to debug), and
 *   - send the visitor a short generic message with no stack traces,
 *     file paths or library versions, which attackers could use.
 */
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { logger } from "../lib/logger.js";

/** Throw this from a route for an expected, user-facing error (e.g. 404). */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** Any request that matched no route. */
export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ error: "Not found" });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  // Invalid input (failed validation): tell the client what was wrong.
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Invalid request",
      details: err.issues.map((i) => ({ path: i.path.map(String).join("."), message: i.message })),
    });
    return;
  }

  // Expected errors we threw on purpose.
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  // Errors from the JSON body parser (malformed JSON, body too large).
  if (typeof err === "object" && err !== null && "type" in err) {
    const type = (err as { type: string }).type;
    if (type === "entity.too.large") {
      res.status(413).json({ error: "Request body too large" });
      return;
    }
    if (type === "entity.parse.failed") {
      res.status(400).json({ error: "Malformed JSON" });
      return;
    }
  }

  // Anything else is a bug. Log everything; reveal nothing.
  logger.error({ err, method: req.method, url: req.originalUrl }, "Unhandled error");
  res.status(500).json({ error: "Internal server error" });
}

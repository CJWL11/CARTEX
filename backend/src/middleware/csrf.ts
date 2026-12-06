/**
 * csrf.ts: blocks Cross-Site Request Forgery.
 *
 * The attack: a malicious site makes a logged-in visitor's browser send a
 * request to OUR API (e.g. "delete my map"), and the browser attaches the
 * login cookie automatically.
 *
 * Defences, for every request that changes something (POST/PUT/PATCH/DELETE):
 *   1. If the browser says where the request came from (Origin header, or
 *      Sec-Fetch-Site), it must be our own site.
 *   2. Bodies must be JSON. A plain HTML form on another site can't send
 *      JSON without the browser asking us first (CORS preflight), and CORS
 *      only allows PUBLIC_ORIGIN.
 * Plus SameSite=Lax cookies (auth.ts) as a third layer.
 */
import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function sameOriginOnly(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.get("origin");
  if (origin && origin !== config.publicOrigin) {
    res.status(403).json({ error: "Cross-site request blocked" });
    return;
  }
  const site = req.get("sec-fetch-site");
  if (!origin && site && site !== "same-origin" && site !== "none") {
    res.status(403).json({ error: "Cross-site request blocked" });
    return;
  }
  if (req.method !== "DELETE" && !req.is("application/json")) {
    res.status(415).json({ error: "Requests must be JSON" });
    return;
  }
  next();
}

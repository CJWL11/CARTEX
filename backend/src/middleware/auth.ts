/**
 * auth.ts: reads the login cookie on every request and protects routes.
 *
 *   loadUser     : if a valid session cookie is present, sets res.locals.user
 *   requireAuth  : 401 unless someone is logged in
 *
 * Cookie settings:
 *   HttpOnly      : page JavaScript can't read it (XSS can't steal it)
 *   Secure        : HTTPS only (in production)
 *   SameSite=Lax  : not sent on cross-site POSTs (CSRF defence, with csrf.ts)
 *   __Host- name  : in production, browser guarantees Secure + Path=/ + no Domain
 */
import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";
import { findSessionUser } from "../services/sessions.js";
import { toPublicUser, type PublicUser } from "../services/users.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      user?: PublicUser;
    }
  }
}

export const SESSION_COOKIE = config.isProd ? "__Host-cartex_session" : "cartex_session";

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0 || part.slice(0, i).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function loadUser(req: Request, res: Response, next: NextFunction): void {
  const token = readCookie(req, SESSION_COOKIE);
  if (token && token.length <= 128) {
    const row = findSessionUser(token);
    if (row) res.locals.user = toPublicUser(row);
  }
  next();
}

export function requireAuth(_req: Request, res: Response, next: NextFunction): void {
  if (!res.locals.user) {
    res.status(401).json({ error: "Please log in first" });
    return;
  }
  next();
}

const cookieOptions = () => ({
  httpOnly: true,
  secure: config.isProd,
  sameSite: "lax" as const,
  path: "/",
});

export function setSessionCookie(res: Response, token: string, expires: Date): void {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), expires });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

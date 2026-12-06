/**
 * sessions.ts: "who is logged in?"
 *
 * Logging in creates a random 256-bit token. The browser keeps it in an
 * HttpOnly cookie (page scripts can't read it, so an XSS bug can't steal
 * it). The database stores only a SHA-256 hash of the token.
 */
import { createHash, randomBytes } from "node:crypto";
import { config } from "../config.js";
import { db, now } from "../lib/db.js";
import type { UserRow } from "./users.js";

const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export function createSession(userId: string): { token: string; expires: Date } {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + config.sessionDays * 24 * 60 * 60 * 1000);
  db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    hashToken(token),
    userId,
    now(),
    expires.toISOString(),
  );
  return { token, expires };
}

export function findSessionUser(token: string): UserRow | undefined {
  return db
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(hashToken(token), now()) as unknown as UserRow | undefined;
}

export function deleteSession(token: string): void {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

/** Housekeeping: run periodically to drop expired logins. */
export function purgeExpiredSessions(): void {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now());
}

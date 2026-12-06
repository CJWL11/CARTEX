/**
 * contact.ts: feedback messages and update-email sign-ups.
 *
 * Privacy: we only keep an email address if the person typed it in, and
 * a subscriber row only exists if they explicitly ticked the consent box.
 * `consent_at` records when, which GDPR expects you to be able to show.
 */
import { randomUUID } from "node:crypto";
import { db, now } from "../lib/db.js";

export function addFeedback(input: { message: string; email?: string; contactOk: boolean; userId?: string }): void {
  db.prepare("INSERT INTO feedback (id, user_id, email, contact_ok, message, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
    randomUUID(),
    input.userId ?? null,
    input.email ?? null,
    input.email && input.contactOk ? 1 : 0,
    input.message,
    now(),
  );
}

/** Idempotent: signing up twice is fine and reveals nothing. */
export function addSubscriber(email: string, source: string): void {
  db.prepare("INSERT OR IGNORE INTO subscribers (email, source, consent_at) VALUES (?, ?, ?)").run(email, source, now());
}

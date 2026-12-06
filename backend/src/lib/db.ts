/**
 * db.ts: the database.
 *
 * SQLite, built into Node (`node:sqlite`), so there's no database server
 * to install, secure or keep running. Everything lives in ONE file:
 *   <DATA_DIR>/cartex.db   (in Docker: the `cartex-data` volume → /data)
 *
 * BACK THIS FILE UP. It holds every account and saved map.
 *
 * SAFETY RULES used throughout the code:
 *   - Always use `?` placeholders. Never build SQL by gluing strings
 *     together (that's how SQL-injection attacks happen).
 *   - Passwords are stored only as scrypt hashes (lib/password.ts).
 *   - Login tokens are stored only as SHA-256 hashes (services/sessions.ts),
 *     so a leaked database can't be used to log in as anyone.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "../config.js";

const inMemory = config.dataDir === ":memory:";
if (!inMemory) mkdirSync(config.dataDir, { recursive: true });

export const db = new DatabaseSync(inMemory ? ":memory:" : join(config.dataDir, "cartex.db"));

db.exec(`
  PRAGMA journal_mode = WAL;     -- safer, faster concurrent reads
  PRAGMA foreign_keys = ON;      -- deleting a user also deletes their maps & sessions
  PRAGMA busy_timeout = 5000;
`);

// ---------------------------------------------------------------------------
// Schema. "IF NOT EXISTS" makes this safe to run on every start.
// To change a table later, add a new numbered migration rather than editing.
// ---------------------------------------------------------------------------
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name  TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS maps (
    id            TEXT PRIMARY KEY,
    user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title         TEXT NOT NULL,
    doc           TEXT NOT NULL,
    feature_count INTEGER NOT NULL,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS maps_user ON maps(user_id, updated_at);

  -- Feedback form. Email only stored if the person chose to give it.
  CREATE TABLE IF NOT EXISTS feedback (
    id         TEXT PRIMARY KEY,
    user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    email      TEXT,
    contact_ok INTEGER NOT NULL DEFAULT 0,
    message    TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- Update emails. A row only exists if the person ticked the consent box.
  CREATE TABLE IF NOT EXISTS subscribers (
    email      TEXT PRIMARY KEY COLLATE NOCASE,
    source     TEXT NOT NULL,
    consent_at TEXT NOT NULL
  );
`);

export const now = (): string => new Date().toISOString();

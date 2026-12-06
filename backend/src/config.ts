/**
 * config.ts: the ONLY place the app reads environment variables.
 *
 * Why this exists:
 *   - Every setting is checked with zod when the app starts.
 *   - If anything is missing or invalid, the app stops immediately with a
 *     clear message. A half-configured server (e.g. one with no CORS origin)
 *     is a security risk, so failing loudly is the safe choice.
 *   - The rest of the code imports `config` and gets typed values, never
 *     raw `process.env` strings.
 */
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  // Must be a full origin such as https://cartex.example.com (no trailing slash).
  PUBLIC_ORIGIN: z.url().transform((s) => s.replace(/\/$/, "")),

  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),

  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

  // Folder for the SQLite database file. ":memory:" = throwaway (tests).
  DATA_DIR: z.string().min(1).default("./data"),

  // How long a login lasts before you have to log in again.
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  // console.error rather than the logger: the logger itself depends on config.
  console.error("❌ Invalid environment configuration. Refusing to start.");
  for (const issue of parsed.error.issues) {
    console.error(`   - ${issue.path.map(String).join(".")}: ${issue.message}`);
  }
  console.error("   See .env.example for the expected values.");
  process.exit(1);
}

// In production we insist on HTTPS for the public origin.
if (parsed.data.NODE_ENV === "production" && !parsed.data.PUBLIC_ORIGIN.startsWith("https://")) {
  console.error("❌ PUBLIC_ORIGIN must use https:// in production. Refusing to start.");
  process.exit(1);
}

export const config = Object.freeze({
  env: parsed.data.NODE_ENV,
  isProd: parsed.data.NODE_ENV === "production",
  port: parsed.data.API_PORT,
  publicOrigin: parsed.data.PUBLIC_ORIGIN,
  trustProxyHops: parsed.data.TRUST_PROXY_HOPS,
  rateLimit: {
    windowMs: parsed.data.RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
    max: parsed.data.RATE_LIMIT_MAX,
  },
  logLevel: parsed.data.LOG_LEVEL,
  dataDir: parsed.data.DATA_DIR,
  sessionDays: parsed.data.SESSION_DAYS,
});

export type Config = typeof config;

/**
 * logger.ts: structured logging with pino.
 *
 * Privacy / security choices:
 *   - Sensitive headers (cookies, auth tokens, IP-revealing headers) are
 *     REDACTED so they never end up in log files.
 *   - Visitor IP addresses are NOT logged by default. That keeps us on the
 *     safe side of GDPR and means a leaked log file reveals very little.
 *   - In development logs are pretty-printed; in production they are JSON
 *     (one line per event), which log tools can search.
 */
import { pino } from "pino";
import { config } from "../config.js";

export const logger = pino({
  level: config.logLevel,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'req.headers["set-cookie"]',
      'req.headers["cf-connecting-ip"]',
      'req.headers["x-forwarded-for"]',
      'req.headers["x-real-ip"]',
      "req.remoteAddress",
      "req.remotePort",
      'res.headers["set-cookie"]',
    ],
    censor: "[redacted]",
  },
  ...(config.isProd
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "HH:MM:ss" },
        },
      }),
});

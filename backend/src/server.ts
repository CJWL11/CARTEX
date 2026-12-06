/**
 * server.ts: the entry point. Starts the HTTP server and handles
 * shutdown and crashes safely.
 *
 * Fail-safe behaviour:
 *   - Graceful shutdown: on SIGTERM/SIGINT (Docker stop, Ctrl+C) we stop
 *     accepting new requests, let in-flight ones finish, then exit.
 *   - Crash handling: an unexpected error leaves the process in an unknown
 *     state, so we log it and exit. Docker's `restart: unless-stopped`
 *     then starts a fresh, clean copy automatically.
 *   - Timeouts: slow or stalled connections are cut off so they can't tie
 *     up the server (a "slowloris" defence).
 */
import { config } from "./config.js";
import { logger } from "./lib/logger.js";
import { createApp } from "./app.js";
import { db } from "./lib/db.js";
import { purgeExpiredSessions } from "./services/sessions.js";

const app = createApp();

// Clear out expired logins once an hour.
setInterval(purgeExpiredSessions, 60 * 60 * 1000).unref();

// Listen on all interfaces INSIDE the container. That is safe because
// docker-compose publishes no ports for this container: only nginx on the
// private Docker network can reach it.
const server = app.listen(config.port, "0.0.0.0", () => {
  logger.info(`CARTEX API listening on port ${config.port} (${config.env})`);
});

server.requestTimeout = 30_000; // whole request must arrive within 30s
server.headersTimeout = 10_000; // headers within 10s
server.keepAliveTimeout = 65_000; // > nginx's default upstream keepalive

// ---- Graceful shutdown --------------------------------------------------
let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received, shutting down gracefully...`);

  server.close((err) => {
    if (err) {
      logger.error({ err }, "Error during shutdown");
      process.exit(1);
    }
    db.close(); // flush and close the database file cleanly
    logger.info("Shutdown complete.");
    process.exit(0);
  });

  // If something hangs, force-exit after 10s rather than hang forever.
  setTimeout(() => {
    logger.error("Forced shutdown after timeout.");
    process.exit(1);
  }, 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// ---- Last-resort crash handlers ----------------------------------------
process.on("unhandledRejection", (reason) => {
  logger.fatal({ reason }, "Unhandled promise rejection, exiting.");
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "Uncaught exception, exiting.");
  process.exit(1);
});

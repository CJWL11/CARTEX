/**
 * app.ts: assembles the Express application.
 *
 * Kept separate from server.ts so tests can import the app without
 * actually opening a network port.
 *
 * Request flow:
 *   security headers / CORS / rate limit  (middleware/security.ts)
 *   -> request logging                    (pino-http)
 *   -> JSON body parser (size-limited)
 *   -> routes                             (routes/*)
 *   -> 404 handler
 *   -> error handler                      (middleware/errors.ts)
 */
import express from "express";
import { pinoHttp } from "pino-http";
import { logger } from "./lib/logger.js";
import { applySecurity } from "./middleware/security.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { healthRouter } from "./routes/health.js";
import { mapsRouter } from "./routes/maps.js";

export function createApp(): express.Express {
  const app = express();

  applySecurity(app);

  app.use(
    pinoHttp({
      logger,
      // Don't flood the logs with health-check pings.
      autoLogging: { ignore: (req) => req.url === "/api/health" },
    }),
  );

  // Refuse bodies over 5 MB (big maps fit; huge payloads are rejected).
  // nginx also caps uploads at 6 MB (frontend/nginx.conf).
  app.use(express.json({ limit: "5mb" }));

  // ---- Routes ----
  // Versioned (/v1/) so the API can change later without breaking old clients.
  app.use("/api/health", healthRouter);
  app.use("/api/v1/maps", mapsRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

/**
 * security.ts: the security middleware stack, applied to every request.
 *
 * Order matters. Each request passes through these layers top to bottom:
 *
 *   1. helmet      : sets safe HTTP response headers
 *   2. cors        : only our own website may call the API from a browser
 *   3. rate limit  : stops one visitor from flooding the server
 *
 * Body-size limits are set in app.ts next to the JSON parser.
 */
import type { Express } from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { config } from "../config.js";

export function applySecurity(app: Express): void {
  // ---------------------------------------------------------------
  // Trust proxy
  // The API never faces the internet directly. In production the chain is
  //   visitor -> Cloudflare -> cloudflared -> nginx -> API
  // nginx replaces X-Forwarded-For with the visitor's real IP (taken from
  // Cloudflare's CF-Connecting-IP header), so we trust exactly ONE hop.
  // That gives `req.ip` the visitor's IP, which the rate limiter needs.
  // Trusting more hops than exist would let attackers fake their IP.
  // ---------------------------------------------------------------
  app.set("trust proxy", config.trustProxyHops);

  // Don't advertise "X-Powered-By: Express" (helps attackers fingerprint us).
  app.disable("x-powered-by");

  // ---------------------------------------------------------------
  // Helmet: secure headers. The API only returns JSON, so the content
  // security policy can be as strict as possible ("load nothing").
  // The website's own CSP lives in frontend/nginx.conf.
  // ---------------------------------------------------------------
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: "same-origin" },
      hsts: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    }),
  );

  // ---------------------------------------------------------------
  // CORS: in production the site and API share one origin (nginx proxies
  // /api), so CORS rarely applies. This is a safety net: any OTHER
  // website trying to call our API from a visitor's browser is refused.
  // ---------------------------------------------------------------
  app.use(
    cors({
      origin: config.publicOrigin,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      credentials: true,
      maxAge: 600,
    }),
  );

  // ---------------------------------------------------------------
  // Rate limiting: a fixed number of requests per IP per window.
  // Over the limit, the client gets HTTP 429 "Too Many Requests".
  // Cloudflare in front also absorbs large-scale DDoS traffic.
  // ---------------------------------------------------------------
  app.use(
    rateLimit({
      windowMs: config.rateLimit.windowMs,
      limit: config.rateLimit.max,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests, please slow down." },
    }),
  );
}

/**
 * A much stricter limiter for "expensive" or sensitive routes
 * (e.g. creating maps, future login endpoints). Apply per-route.
 */
export const strictLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many requests, please slow down." },
});

/**
 * Login / sign-up limiter: 10 FAILED attempts per IP per 15 minutes.
 * Successful logins don't count, so real users aren't locked out.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait 15 minutes and try again." },
});

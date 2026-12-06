/**
 * auth.ts: accounts.
 *
 *   POST /api/v1/auth/register        create account + log in
 *   POST /api/v1/auth/login           log in
 *   POST /api/v1/auth/logout          log out (this device)
 *   GET  /api/v1/auth/me              who am I? ({ user: null } if logged out)
 *   POST /api/v1/auth/account/delete  delete account + all its maps (needs password)
 *
 * Brute-force protection: failed attempts are limited per IP (authLimiter).
 */
import { Router, type Response } from "express";
import { z } from "zod";
import { HttpError } from "../middleware/errors.js";
import { authLimiter } from "../middleware/security.js";
import { clearSessionCookie, readCookie, requireAuth, SESSION_COOKIE, setSessionCookie } from "../middleware/auth.js";
import { dummyHash, hashPassword, verifyPassword } from "../lib/password.js";
import { createSession, deleteSession } from "../services/sessions.js";
import { createUser, deleteUser, findUserByEmail, findUserById, toPublicUser } from "../services/users.js";

export const authRouter = Router();

export const EmailField = z
  .string()
  .trim()
  .max(254)
  .email("Please enter a valid email address")
  .transform((s) => s.toLowerCase());

const RegisterBody = z.strictObject({
  email: EmailField,
  password: z.string().min(10, "Password must be at least 10 characters").max(200),
  displayName: z.string().trim().min(1, "Please enter a name").max(60),
});

const LoginBody = z.strictObject({
  email: EmailField,
  password: z.string().min(1).max(200),
});

const DeleteBody = z.strictObject({ password: z.string().min(1).max(200) });

function startSession(res: Response, userId: string): void {
  const { token, expires } = createSession(userId);
  setSessionCookie(res, token, expires);
}

authRouter.post("/register", authLimiter, async (req, res) => {
  const body = RegisterBody.parse(req.body);
  if (findUserByEmail(body.email)) {
    throw new HttpError(409, "An account with that email already exists. Try logging in.");
  }
  const passwordHash = await hashPassword(body.password);
  let user;
  try {
    user = createUser({ email: body.email, displayName: body.displayName, passwordHash });
  } catch (err) {
    // Two sign-ups with the same email at the same moment.
    if (String(err).includes("UNIQUE")) throw new HttpError(409, "An account with that email already exists.");
    throw err;
  }
  startSession(res, user.id);
  res.status(201).json({ user: toPublicUser(user) });
});

authRouter.post("/login", authLimiter, async (req, res) => {
  const body = LoginBody.parse(req.body);
  const user = findUserByEmail(body.email);
  // Always run a hash check, even for unknown emails (see dummyHash).
  const ok = await verifyPassword(body.password, user?.password_hash ?? (await dummyHash()));
  if (!user || !ok) throw new HttpError(401, "Email or password is incorrect");
  startSession(res, user.id);
  res.json({ user: toPublicUser(user) });
});

authRouter.post("/logout", (req, res) => {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) deleteSession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get("/me", (_req, res) => {
  res.json({ user: res.locals.user ?? null });
});

authRouter.post("/account/delete", authLimiter, requireAuth, async (req, res) => {
  const { password } = DeleteBody.parse(req.body);
  const user = findUserById(res.locals.user!.id);
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    throw new HttpError(401, "Password is incorrect");
  }
  deleteUser(user.id);
  clearSessionCookie(res);
  res.json({ ok: true });
});

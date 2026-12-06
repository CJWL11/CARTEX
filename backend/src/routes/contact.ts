/**
 * contact.ts: public forms.
 *
 *   POST /api/v1/feedback   { message, email?, contactOk? }
 *   POST /api/v1/subscribe  { email, consent: true }
 *
 * Both are strictly rate-limited to stop spam floods.
 */
import { Router } from "express";
import { z } from "zod";
import { strictLimiter } from "../middleware/security.js";
import { addFeedback, addSubscriber } from "../services/contact.js";
import { EmailField } from "./auth.js";

export const contactRouter = Router();

const FeedbackBody = z.strictObject({
  message: z.string().trim().min(3, "Please write a little more").max(4000),
  email: z.union([EmailField, z.literal("")]).optional(),
  contactOk: z.boolean().default(false),
});

const SubscribeBody = z.strictObject({
  email: EmailField,
  // Must be exactly `true`: no tick, no sign-up.
  consent: z.literal(true, { error: "Please tick the box to agree to update emails" }),
  source: z.enum(["home", "register"]).default("home"),
});

contactRouter.post("/feedback", strictLimiter, (req, res) => {
  const body = FeedbackBody.parse(req.body);
  addFeedback({
    message: body.message,
    email: body.email || undefined,
    contactOk: body.contactOk,
    userId: res.locals.user?.id,
  });
  res.status(201).json({ ok: true });
});

contactRouter.post("/subscribe", strictLimiter, (req, res) => {
  const body = SubscribeBody.parse(req.body);
  addSubscriber(body.email, body.source);
  res.status(201).json({ ok: true });
});

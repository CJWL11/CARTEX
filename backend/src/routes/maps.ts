/**
 * maps.ts: API routes for custom maps.
 *
 *   GET  /api/v1/maps       list maps
 *   GET  /api/v1/maps/:id   fetch one map
 *   POST /api/v1/maps       create a map
 *
 * RULE: never trust input from the browser. Every body and URL parameter
 * is checked against a zod schema before use. Anything unexpected is
 * rejected with 400 (handled in middleware/errors.ts).
 */
import { Router } from "express";
import { z } from "zod";
import { mapStore } from "../services/mapStore.js";
import { HttpError } from "../middleware/errors.js";
import { strictLimiter } from "../middleware/security.js";
import { MapDocSchema } from "../schemas/mapDoc.js";

export const mapsRouter = Router();

// ---- Validation schemas -------------------------------------------------

const IdParam = z.object({ id: z.uuid() });

// strictObject = reject unknown fields instead of silently storing them.
const NewMapBody = z.strictObject({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).default(""),
  doc: MapDocSchema, // the full map, validated field by field
});

// ---- Routes -------------------------------------------------------------

mapsRouter.get("/", async (_req, res) => {
  const maps = await mapStore.list();
  // Return summaries only; full feature data comes from GET /:id.
  res.json(
    maps.map(({ id, title, description, createdAt, updatedAt }) => ({
      id,
      title,
      description,
      createdAt,
      updatedAt,
    })),
  );
});

mapsRouter.get("/:id", async (req, res) => {
  const { id } = IdParam.parse(req.params);
  const map = await mapStore.get(id);
  if (!map) throw new HttpError(404, "Map not found");
  res.json(map);
});

mapsRouter.post("/", strictLimiter, async (req, res) => {
  const body = NewMapBody.parse(req.body);
  const created = await mapStore.create(body);
  res.status(201).json(created);
});

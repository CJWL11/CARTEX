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

export const mapsRouter = Router();

// ---- Validation schemas -------------------------------------------------

const IdParam = z.object({ id: z.string().uuid() });

const LngLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

const NewMapBody = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).default(""),
    view: z.object({
      center: LngLat,
      zoom: z.number().min(0).max(22),
    }),
    features: z
      .object({
        type: z.literal("FeatureCollection"),
        // Detailed GeoJSON validation comes with the drawing tools.
        // For now: cap the count so nobody can upload a gigantic payload.
        features: z.array(z.unknown()).max(5000),
      })
      .default({ type: "FeatureCollection", features: [] }),
  })
  .strict(); // reject unknown fields instead of silently storing them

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

/**
 * maps.ts: a logged-in user's saved maps.
 *
 *   GET    /api/v1/maps       list my maps (summaries)
 *   GET    /api/v1/maps/:id   one map, full document
 *   POST   /api/v1/maps       save a new map        { doc }
 *   PUT    /api/v1/maps/:id   overwrite a map       { doc }
 *   DELETE /api/v1/maps/:id   delete a map
 *
 * RULE: never trust input from the browser. Every body and URL parameter
 * is checked against a zod schema before use.
 */
import { Router } from "express";
import { z } from "zod";
import { HttpError } from "../middleware/errors.js";
import { requireAuth } from "../middleware/auth.js";
import { strictLimiter } from "../middleware/security.js";
import { MapDocSchema } from "../schemas/mapDoc.js";
import { createMap, deleteMap, getMap, listMaps, updateMap } from "../services/maps.js";

export const mapsRouter = Router();
mapsRouter.use(requireAuth);

const IdParam = z.object({ id: z.uuid() });
const MapBody = z.strictObject({ doc: MapDocSchema });

mapsRouter.get("/", (_req, res) => {
  res.json(listMaps(res.locals.user!.id));
});

mapsRouter.get("/:id", (req, res) => {
  const { id } = IdParam.parse(req.params);
  const map = getMap(res.locals.user!.id, id);
  if (!map) throw new HttpError(404, "Map not found");
  res.json(map);
});

mapsRouter.post("/", strictLimiter, (req, res) => {
  const { doc } = MapBody.parse(req.body);
  res.status(201).json(createMap(res.locals.user!.id, doc));
});

mapsRouter.put("/:id", strictLimiter, (req, res) => {
  const { id } = IdParam.parse(req.params);
  const { doc } = MapBody.parse(req.body);
  const updated = updateMap(res.locals.user!.id, id, doc);
  if (!updated) throw new HttpError(404, "Map not found");
  res.json(updated);
});

mapsRouter.delete("/:id", (req, res) => {
  const { id } = IdParam.parse(req.params);
  if (!deleteMap(res.locals.user!.id, id)) throw new HttpError(404, "Map not found");
  res.status(204).end();
});

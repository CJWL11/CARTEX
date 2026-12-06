/**
 * mapDoc.ts: server-side validation of a CARTEX map document.
 *
 * Mirrors frontend/src/editor/types.ts. If you change the map format there,
 * change it here too (and keep LIMITS in sync).
 *
 * Unknown fields are stripped, every number must be finite, and every list
 * has a maximum length, so a hostile request can't store junk or exhaust memory.
 */
import { z } from "zod";

export const FEATURE_KINDS = ["road", "river", "treeline", "contour", "building", "woodland", "water", "label"] as const;
export const ROAD_CLASSES = ["major", "secondary", "minor", "track", "path"] as const;
export const FOREST_TYPES = ["deciduous", "coniferous", "mixed", "scrub", "orchard"] as const;
export const RIVER_CLASSES = ["stream", "river", "major"] as const;
export const TREELINE_CLASSES = ["hedge", "treeline", "belt"] as const;

const Vec = z.object({ x: z.number(), y: z.number() });

export const FeatureSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(FEATURE_KINDS),
  points: z.array(Vec).min(1).max(10_000),
  name: z.string().max(200),
  roadClass: z.enum(ROAD_CLASSES).optional(),
  forestType: z.enum(FOREST_TYPES).optional(),
  riverClass: z.enum(RIVER_CLASSES).optional(),
  treeClass: z.enum(TREELINE_CLASSES).optional(),
  elevation: z.number().min(-100_000).max(100_000).optional(),
  size: z.number().min(1).max(10_000).optional(),
});

export const MapDocSchema = z.object({
  version: z.literal(1),
  title: z.string().trim().min(1).max(120),
  width: z.number().min(100).max(50_000),
  height: z.number().min(100).max(50_000),
  gridSpacing: z.number().min(1).max(10_000),
  features: z.array(FeatureSchema).max(20_000),
});

export type MapDoc = z.infer<typeof MapDocSchema>;

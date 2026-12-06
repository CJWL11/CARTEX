/**
 * validate.ts: turns UNTRUSTED data (an opened file, browser storage)
 * into a safe MapDoc, or throws a readable error.
 *
 * Never trust a file just because it has the right extension. Every field
 * is type-checked and size-limited, unknown fields are dropped, and text
 * is only ever displayed with textContent / canvas, never as HTML.
 */
import {
  FEATURE_KINDS,
  FOREST_TYPES,
  KIND_INFO,
  LIMITS,
  RIVER_CLASSES,
  ROAD_CLASSES,
  TREELINE_CLASSES,
  minPoints,
  newId,
  type Feature,
  type FeatureKind,
  type ForestType,
  type MapDoc,
  type RiverClass,
  type RoadClass,
  type TreelineClass,
  type Vec,
} from "./types";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function num(v: unknown, min: number, max: number, field: string): number {
  if (!isNum(v) || v < min || v > max) throw new Error(`"${field}" must be a number between ${min} and ${max}`);
  return v;
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

export function parseDoc(raw: unknown): MapDoc {
  if (!isObj(raw)) throw new Error("This is not a CARTEX map file");
  if (raw.version !== 1) throw new Error("Unsupported map file version");
  if (!Array.isArray(raw.features)) throw new Error("Map file has no features list");
  if (raw.features.length > LIMITS.maxFeatures) throw new Error(`Too many features (max ${LIMITS.maxFeatures})`);

  const seen = new Set<string>();
  const features: Feature[] = [];
  raw.features.forEach((f, i) => {
    const feature = parseFeature(f, i);
    if (seen.has(feature.id)) feature.id = newId(); // repair duplicate ids
    seen.add(feature.id);
    features.push(feature);
  });

  return {
    version: 1,
    title: str(raw.title, LIMITS.maxTitle).trim() || "Untitled",
    width: num(raw.width, LIMITS.minSheet, LIMITS.maxSheet, "width"),
    height: num(raw.height, LIMITS.minSheet, LIMITS.maxSheet, "height"),
    gridSpacing: num(raw.gridSpacing, 1, 10_000, "gridSpacing"),
    features,
  };
}

/**
 * Validate ONE feature (throws a readable error if it is unusable).
 * Exported so the clipboard can reuse exactly the same checks as files.
 */
export function parseFeature(raw: unknown, index: number): Feature {
  const where = `feature #${index + 1}`;
  if (!isObj(raw)) throw new Error(`${where} is not an object`);
  if (!FEATURE_KINDS.includes(raw.kind as FeatureKind)) throw new Error(`${where} has an unknown kind`);
  const kind = raw.kind as FeatureKind;

  if (!Array.isArray(raw.points) || raw.points.length > LIMITS.maxPoints) throw new Error(`${where} has invalid points`);
  const points: Vec[] = raw.points.map((p) => {
    if (!isObj(p) || !isNum(p.x) || !isNum(p.y)) throw new Error(`${where} has an invalid point`);
    return { x: p.x, y: p.y };
  });
  if (points.length < minPoints(kind)) throw new Error(`${where} has too few points`);
  if (KIND_INFO[kind].geometry === "point") points.length = 1;

  const f: Feature = {
    id: typeof raw.id === "string" && raw.id.length > 0 && raw.id.length <= 64 ? raw.id : newId(),
    kind,
    points,
    name: str(raw.name, LIMITS.maxName),
  };
  if (kind === "road") {
    f.roadClass = ROAD_CLASSES.includes(raw.roadClass as RoadClass) ? (raw.roadClass as RoadClass) : "minor";
  }
  // Each style field is kept only on its own kind; missing/unknown values get the default.
  if (kind === "woodland") {
    f.forestType = FOREST_TYPES.includes(raw.forestType as ForestType) ? (raw.forestType as ForestType) : "deciduous";
  }
  if (kind === "river") {
    f.riverClass = RIVER_CLASSES.includes(raw.riverClass as RiverClass) ? (raw.riverClass as RiverClass) : "river";
  }
  if (kind === "treeline") {
    f.treeClass = TREELINE_CLASSES.includes(raw.treeClass as TreelineClass) ? (raw.treeClass as TreelineClass) : "treeline";
  }
  if (kind === "contour") f.elevation = isNum(raw.elevation) ? Math.max(-100_000, Math.min(100_000, raw.elevation)) : 0;
  if (kind === "label") f.size = isNum(raw.size) ? Math.max(1, Math.min(10_000, raw.size)) : 30;
  return f;
}

/**
 * Validate a LIST of features, silently dropping any that are invalid
 * (used for the clipboard, where a few bad items shouldn't ruin a paste).
 * Duplicate ids are repaired.
 */
export function parseFeatures(raw: readonly unknown[]): Feature[] {
  const out: Feature[] = [];
  const seen = new Set<string>();
  raw.slice(0, LIMITS.maxFeatures).forEach((item, i) => {
    try {
      const f = parseFeature(item, i);
      if (seen.has(f.id)) f.id = newId();
      seen.add(f.id);
      out.push(f);
    } catch {
      /* invalid item: skip it */
    }
  });
  return out;
}

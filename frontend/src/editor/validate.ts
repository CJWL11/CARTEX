/**
 * validate.ts: turns UNTRUSTED data (an opened file, browser storage)
 * into a safe MapDoc, or throws a readable error.
 *
 * Never trust a file just because it has the right extension. Every field
 * is type-checked and size-limited, unknown fields are dropped, and text
 * is only ever displayed with textContent / canvas, never as HTML.
 */
import { FEATURE_KINDS, KIND_INFO, LIMITS, ROAD_CLASSES, minPoints, newId, type Feature, type FeatureKind, type MapDoc, type RoadClass, type Vec } from "./types";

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
    title: str(raw.title, LIMITS.maxTitle).trim() || "Untitled map",
    width: num(raw.width, LIMITS.minSheet, LIMITS.maxSheet, "width"),
    height: num(raw.height, LIMITS.minSheet, LIMITS.maxSheet, "height"),
    gridSpacing: num(raw.gridSpacing, 1, 10_000, "gridSpacing"),
    features,
  };
}

function parseFeature(raw: unknown, index: number): Feature {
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
  if (kind === "contour") f.elevation = isNum(raw.elevation) ? Math.max(-100_000, Math.min(100_000, raw.elevation)) : 0;
  if (kind === "label") f.size = isNum(raw.size) ? Math.max(1, Math.min(10_000, raw.size)) : 30;
  return f;
}

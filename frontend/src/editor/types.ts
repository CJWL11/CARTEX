/**
 * types.ts: the DATA MODEL of a CARTEX map.
 *
 * A map is a "sheet" of a given size in METRES holding a list of features.
 * Everything a user draws (a road, a wood, a label...) is one Feature with
 * a list of points. This file is the single source of truth for what a map
 * looks like as data: the saved .cartex.json file and the API both use it.
 *
 * Coordinates: x grows to the east, y grows to the SOUTH (like the screen),
 * and (0,0) is the top-left corner of the sheet. Grid references flip y so
 * northings count up from the bottom, as on a real map.
 */
import { palette } from "./palette";

export interface Vec {
  x: number;
  y: number;
}

export const FEATURE_KINDS = [
  "road",
  "river",
  "treeline",
  "contour",
  "building",
  "woodland",
  "water",
  "label",
] as const;
export type FeatureKind = (typeof FEATURE_KINDS)[number];

export const ROAD_CLASSES = ["major", "secondary", "minor", "track", "path"] as const;
export type RoadClass = (typeof ROAD_CLASSES)[number];

/** Woodland kinds: each has its own fill colour and tree symbol. */
export const FOREST_TYPES = ["deciduous", "coniferous", "mixed", "scrub", "orchard"] as const;
export type ForestType = (typeof FOREST_TYPES)[number];

/** Rivers, smallest to largest. */
export const RIVER_CLASSES = ["stream", "river", "major"] as const;
export type RiverClass = (typeof RIVER_CLASSES)[number];

/** Tree lines: a thin hedge, a single row of trees, or a wide shelter belt. */
export const TREELINE_CLASSES = ["hedge", "treeline", "belt"] as const;
export type TreelineClass = (typeof TREELINE_CLASSES)[number];

/** line = open polyline, area = closed polygon, point = single anchor. */
export type Geometry = "line" | "area" | "point";

export interface Feature {
  id: string;
  kind: FeatureKind;
  points: Vec[];
  /** Display name. For text labels this is the text itself. */
  name: string;
  /** Roads only. */
  roadClass?: RoadClass;
  /** Woodland only. Missing = "deciduous". */
  forestType?: ForestType;
  /** Rivers only. Missing = "river". */
  riverClass?: RiverClass;
  /** Tree lines only. Missing = "treeline". */
  treeClass?: TreelineClass;
  /** Contours only: height in metres. */
  elevation?: number;
  /** Text labels only: text height in metres (so it scales with the map). */
  size?: number;
}

export interface MapDoc {
  /** File-format version. Bump it when the format changes incompatibly. */
  version: 1;
  title: string;
  /** Sheet size in metres. */
  width: number;
  height: number;
  /** Size of one grid square in metres. */
  gridSpacing: number;
  features: Feature[];
}

export const KIND_INFO: Record<FeatureKind, { label: string; geometry: Geometry }> = {
  road: { label: "Road", geometry: "line" },
  river: { label: "River / stream", geometry: "line" },
  treeline: { label: "Tree line / hedge", geometry: "line" },
  contour: { label: "Contour", geometry: "line" },
  building: { label: "Building", geometry: "area" },
  woodland: { label: "Woodland", geometry: "area" },
  water: { label: "Lake / pond", geometry: "area" },
  label: { label: "Text label", geometry: "point" },
};

/** Real-world widths (metres) and the minimum on-screen width so roads stay visible when zoomed out. */
export const ROAD_INFO: Record<RoadClass, { label: string; width: number; minPx: number; fill: string }> = {
  major: { label: "Main road", width: 10, minPx: 4.5, fill: palette.roadMajor },
  secondary: { label: "Secondary road", width: 8, minPx: 4, fill: palette.roadSecondary },
  minor: { label: "Minor road", width: 6, minPx: 3.2, fill: palette.roadMinor },
  track: { label: "Track", width: 4, minPx: 3, fill: palette.paper },
  path: { label: "Footpath", width: 1.5, minPx: 1.4, fill: palette.path },
};

/** Fill colour behind the tree symbols of each kind of woodland. */
export const FOREST_INFO: Record<ForestType, { label: string; fill: string }> = {
  deciduous: { label: "Deciduous wood", fill: palette.wood },
  coniferous: { label: "Coniferous wood", fill: palette.woodConiferous },
  mixed: { label: "Mixed wood", fill: palette.woodMixed },
  scrub: { label: "Scrub / heath", fill: palette.woodScrub },
  orchard: { label: "Orchard", fill: palette.woodOrchard },
};

/** River widths in metres (with a minimum on-screen width in pixels) and colour. */
export const RIVER_INFO: Record<RiverClass, { label: string; width: number; minPx: number; color: string }> = {
  stream: { label: "Stream", width: 2, minPx: 1, color: palette.stream },
  river: { label: "River", width: 6, minPx: 1.6, color: palette.river },
  major: { label: "Major river", width: 14, minPx: 3, color: palette.river },
};

/** Tree-line widths in metres (with a minimum on-screen width in pixels). */
export const TREELINE_INFO: Record<TreelineClass, { label: string; width: number; minPx: number }> = {
  hedge: { label: "Hedge", width: 2, minPx: 2.4 },
  treeline: { label: "Tree line", width: 5, minPx: 4.4 },
  belt: { label: "Tree belt", width: 16, minPx: 10 },
};

const MIN_POINTS: Record<Geometry, number> = { line: 2, area: 3, point: 1 };
export const minPoints = (kind: FeatureKind): number => MIN_POINTS[KIND_INFO[kind].geometry];

/**
 * Hard limits. They keep files and API requests to a sane size.
 * They MUST match backend/src/schemas/mapDoc.ts.
 */
export const LIMITS = {
  minSheet: 100,
  maxSheet: 50_000,
  maxFeatures: 20_000,
  maxPoints: 10_000,
  maxName: 200,
  maxTitle: 120,
} as const;

/** Unique id for a new feature. */
export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyDoc(): MapDoc {
  return { version: 1, title: "Untitled", width: 2000, height: 2000, gridSpacing: 100, features: [] };
}

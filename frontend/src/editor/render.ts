/**
 * render.ts: draws a map onto a <canvas> in topographic style.
 *
 * Layers are painted bottom-to-top, like sheets of tracing paper:
 *
 *   desk → paper sheet → woodland → water → contours → rivers →
 *   tree lines → buildings → roads → grid → names & labels →
 *   sheet border → selection highlight (editor only)
 *
 * The same function draws the live editor AND the PNG export, so what
 * you see is exactly what you export.
 */
import type { Camera } from "./camera";
import type { ViewOptions } from "./store";
import { palette as c } from "./palette";
import {
  FOREST_INFO,
  KIND_INFO,
  RIVER_INFO,
  ROAD_INFO,
  TREELINE_INFO,
  type Feature,
  type FeatureKind,
  type ForestType,
  type MapDoc,
  type RiverClass,
  type RoadClass,
  type TreelineClass,
  type Vec,
} from "./types";
import { bearing, centroid, dist, formatDistance, longestSegment, polylineLength } from "./geometry";

export interface RenderOptions {
  view: ViewOptions;
  /** Ids of every selected feature (handles show only when exactly one). */
  selectedIds?: readonly string[];
  activeVertex?: number | null;
  /** PNG export: no desk background, no selection. */
  forExport?: boolean;
}

/** Minor roads first so main roads are drawn on top at junctions. */
const ROAD_ORDER: RoadClass[] = ["path", "track", "minor", "secondary", "major"];

export const labelFont = (px: number): string => `700 ${px}px Georgia, "Palatino Linotype", serif`;

/** On-screen road width: real width, but never thinner than minPx. */
export function roadPx(cls: RoadClass, scale: number): number {
  const info = ROAD_INFO[cls];
  return Math.max(info.width * scale, info.minPx);
}

/** On-screen river width: real width, but never thinner than minPx. */
export function riverPx(cls: RiverClass, scale: number): number {
  const info = RIVER_INFO[cls];
  return Math.max(info.width * scale, info.minPx);
}

/** On-screen width of a tree line / hedge / belt. */
export function treelinePx(cls: TreelineClass, scale: number): number {
  const info = TREELINE_INFO[cls];
  return Math.max(info.width * scale, info.minPx);
}

/** Half the drawn width of a line feature, in pixels (used for hit-testing). */
export function lineHalfWidthPx(f: Feature, scale: number): number {
  switch (f.kind) {
    case "road":
      return roadPx(f.roadClass ?? "minor", scale) / 2 + 1;
    case "river":
      return riverPx(f.riverClass ?? "river", scale) / 2;
    case "treeline":
      return treelinePx(f.treeClass ?? "treeline", scale) / 2;
    default:
      return 1;
  }
}

export const labelPx = (f: Feature, scale: number): number => (f.size ?? 30) * scale;

// ---------------------------------------------------------------------------

/** Big open skylights over the editor desk: [x, y, half-width, half-height], fractions of the view. */
const SKYLIGHTS: readonly (readonly [number, number, number, number])[] = [
  [0.22, 0.12, 0.34, 0.3],
  [0.7, 0.06, 0.38, 0.32],
  [0.5, 0.78, 0.42, 0.3],
];

export function renderMap(
  g: CanvasRenderingContext2D,
  doc: MapDoc,
  cam: Camera,
  w: number,
  h: number,
  opts: RenderOptions,
): void {
  g.save();
  if (opts.forExport) {
    g.fillStyle = c.paper;
    g.fillRect(0, 0, w, h);
  } else {
    // The "room": dark teal throughout, lit by a few big, open skylights that
    // throw soft, faint pools of green-tinted light, with corners in shadow.
    const r = Math.max(w, h);
    const base = g.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, r * 0.8);
    base.addColorStop(0, c.desk);
    base.addColorStop(0.55, c.deskMid);
    base.addColorStop(1, c.deskDeep);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    // Skylights: [x, y, half-width, half-height] as fractions of the view.
    for (const [sx, sy, rx, ry] of SKYLIGHTS) {
      g.save();
      g.translate(sx * w, sy * h);
      g.scale((rx * w) / r, (ry * h) / r);
      const pool = g.createRadialGradient(0, 0, 0, 0, 0, r);
      pool.addColorStop(0, c.deskLight);
      pool.addColorStop(0.45, c.deskLightSoft);
      pool.addColorStop(1, "rgba(190, 235, 200, 0)");
      g.fillStyle = pool;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.restore();
    }

    const vignette = g.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.45, r * 0.75);
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, c.deskDark);
    g.fillStyle = vignette;
    g.fillRect(0, 0, w, h);
  }

  const o = cam.toScreen({ x: 0, y: 0 });
  const sw = doc.width * cam.scale;
  const sh = doc.height * cam.scale;

  // Paper sheet lifted off the desk with a deep, soft shadow.
  g.save();
  if (!opts.forExport) {
    g.shadowColor = "rgba(0, 0, 0, 0.55)";
    g.shadowBlur = 48;
    g.shadowOffsetY = 22;
  }
  g.fillStyle = c.paper;
  g.fillRect(o.x, o.y, sw, sh);
  g.restore();

  // Everything below is clipped to the sheet.
  g.save();
  g.beginPath();
  g.rect(o.x, o.y, sw, sh);
  g.clip();

  const k = groupByKind(doc.features);
  drawWoodland(g, cam, k.woodland, o);
  drawWater(g, cam, k.water);
  if (opts.view.showContours) drawContours(g, cam, k.contour, opts.view.showLabels);
  drawRivers(g, cam, k.river);
  drawTreelines(g, cam, k.treeline);
  drawBuildings(g, cam, k.building);
  drawRoads(g, cam, k.road);
  if (opts.view.showGrid) drawGrid(g, doc, cam, o, w, h);
  if (opts.view.showLabels) {
    drawNames(g, cam, doc.features);
    drawTextLabels(g, cam, k.label);
  }
  g.restore();

  g.strokeStyle = c.sheetBorder;
  g.lineWidth = 2;
  g.strokeRect(o.x, o.y, sw, sh);

  if (!opts.forExport && opts.selectedIds && opts.selectedIds.length) {
    const ids = new Set(opts.selectedIds);
    const single = ids.size === 1; // vertex handles only make sense for one feature
    for (const f of doc.features) {
      if (ids.has(f.id)) drawSelection(g, cam, f, single, single ? (opts.activeVertex ?? null) : null);
    }
  }
  g.restore();
}

function groupByKind(features: readonly Feature[]): Record<FeatureKind, Feature[]> {
  const out: Record<FeatureKind, Feature[]> = {
    road: [], river: [], treeline: [], contour: [], building: [], woodland: [], water: [], label: [],
  };
  for (const f of features) out[f.kind].push(f);
  return out;
}

export function tracePath(g: CanvasRenderingContext2D, cam: Camera, pts: readonly Vec[], closed: boolean): void {
  g.beginPath();
  pts.forEach((p, i) => {
    const s = cam.toScreen(p);
    if (i === 0) g.moveTo(s.x, s.y);
    else g.lineTo(s.x, s.y);
  });
  if (closed) g.closePath();
}

/** Text with a paper-coloured outline ("halo") so it reads over any line. */
export function haloText(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  color: string,
  angle = 0,
  halo = 3,
): void {
  g.save();
  g.translate(x, y);
  if (angle) g.rotate(angle);
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.strokeStyle = c.halo;
  g.lineWidth = halo;
  g.strokeText(text, 0, 0);
  g.fillStyle = color;
  g.fillText(text, 0, 0);
  g.restore();
}

/** Keep rotated text the right way up. */
function readableAngle(a: number): number {
  if (a > Math.PI / 2) return a - Math.PI;
  if (a < -Math.PI / 2) return a + Math.PI;
  return a;
}

// ---------------- Feature layers ----------------

// ---- Woodland tree symbols ----

type Pen = CanvasRenderingContext2D;

/** A round broadleaf tree: a ball of leaves on a short trunk. */
function roundTree(p: Pen, x: number, y: number, color: string): void {
  p.fillStyle = color;
  p.beginPath();
  p.arc(x, y, 2.6, 0, Math.PI * 2);
  p.fill();
  p.fillRect(x - 0.5, y + 2, 1, 3);
}

/** A pointed conifer (fir): a small triangle on a short trunk. */
function firTree(p: Pen, x: number, y: number, color: string): void {
  p.fillStyle = color;
  p.beginPath();
  p.moveTo(x, y - 4);
  p.lineTo(x + 3, y + 2.5);
  p.lineTo(x - 3, y + 2.5);
  p.closePath();
  p.fill();
  p.fillRect(x - 0.5, y + 2.5, 1, 2.5);
}

/** A tuft of scrub: three little strokes fanning out of one point. */
function tuft(p: Pen, x: number, y: number, color: string): void {
  p.strokeStyle = color;
  p.lineWidth = 1;
  p.lineCap = "round";
  p.beginPath();
  p.moveTo(x - 2.5, y + 1.5);
  p.lineTo(x - 1.2, y - 2);
  p.moveTo(x, y + 1.5);
  p.lineTo(x, y - 3);
  p.moveTo(x + 2.5, y + 1.5);
  p.lineTo(x + 1.2, y - 2);
  p.stroke();
}

/**
 * Each forest type is one large tile of trees scattered at random (seeded, so it
 * looks the same every time) rather than a small, obviously repeating grid.
 * Trees near an edge are also drawn on the opposite side so the tile wraps
 * without seams. Tiles are drawn at 2x for sharp edges and cached.
 */
const forestTiles = new Map<ForestType, HTMLCanvasElement>();
const TILE_RES = 2; // tile pixels per CSS pixel

/** Small deterministic random generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getForestTile(type: ForestType): HTMLCanvasElement {
  const cached = forestTiles.get(type);
  if (cached) return cached;

  const t = document.createElement("canvas");
  const p = t.getContext("2d")!;

  if (type === "orchard") {
    // Orchards really are planted in rows, so they keep a regular grid.
    const size = 16;
    t.width = t.height = size * TILE_RES;
    p.scale(TILE_RES, TILE_RES);
    p.fillStyle = c.woodOrchardTree;
    p.beginPath();
    p.arc(8, 8, 2.4, 0, Math.PI * 2);
    p.fill();
    forestTiles.set(type, t);
    return t;
  }

  // Jittered grid: one possible tree per cell, nudged well off-centre,
  // some cells left empty, sizes varied a little. Reads as natural scatter.
  const { spacing, empty } = {
    deciduous: { spacing: 13, empty: 0.22 },
    coniferous: { spacing: 12, empty: 0.2 },
    mixed: { spacing: 13, empty: 0.22 },
    scrub: { spacing: 15, empty: 0.4 },
  }[type];
  const cells = 12;
  const size = cells * spacing;
  t.width = t.height = size * TILE_RES;
  p.scale(TILE_RES, TILE_RES);
  const rand = seeded(0x51ab1e + type.length * 977);

  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      if (rand() < empty) continue;
      // offset rows by half a cell, then jitter up to ~45% of a cell each way
      const x = (i + 0.5 + (j % 2) * 0.5 + (rand() - 0.5) * 0.9) * spacing;
      const y = (j + 0.5 + (rand() - 0.5) * 0.9) * spacing;
      const k = 0.8 + rand() * 0.4;
      const pick = rand();
      // draw the tree, plus wrapped copies where it crosses an edge
      for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) {
          const tx = x + dx;
          const ty = y + dy;
          if (tx < -8 || tx > size + 8 || ty < -8 || ty > size + 8) continue;
          p.save();
          p.translate(tx, ty);
          p.scale(k, k);
          if (type === "deciduous") roundTree(p, 0, 0, c.woodTree);
          else if (type === "coniferous") firTree(p, 0, 0, c.woodConiferousTree);
          else if (type === "mixed") {
            if (pick < 0.5) roundTree(p, 0, 0, c.woodTree);
            else firTree(p, 0, 0, c.woodConiferousTree);
          } else if (pick < 0.6) tuft(p, 0, 0, c.woodScrubTree);
          else {
            p.fillStyle = c.woodScrubTree;
            p.beginPath();
            p.arc(0, 0, 1, 0, Math.PI * 2);
            p.fill();
          }
          p.restore();
        }
      }
    }
  }
  forestTiles.set(type, t);
  return t;
}

/**
 * How big the tree symbols are drawn at this zoom. They grow only gently as
 * you zoom (cube root of the zoom), so they stay legible symbols rather than
 * ballooning in close or vanishing when zoomed out.
 */
function treeSymbolScale(cam: Camera): number {
  return Math.min(1.8, Math.max(0.55, Math.cbrt(cam.scale / 0.4)));
}

/** Outline colour of each woodland type. */
const FOREST_EDGE: Record<ForestType, string> = {
  deciduous: c.woodEdge,
  coniferous: c.woodConiferousEdge,
  mixed: c.woodEdge,
  scrub: c.woodScrubEdge,
  orchard: c.woodOrchardEdge,
};

function drawWoodland(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[], origin: Vec): void {
  if (!fs.length) return;
  // One pattern per forest type, created lazily for this frame.
  const patterns = new Map<ForestType, CanvasPattern | null>();
  const k = treeSymbolScale(cam) / TILE_RES;
  for (const f of fs) {
    const type = f.forestType ?? "deciduous";
    let pattern = patterns.get(type);
    if (pattern === undefined) {
      pattern = g.createPattern(getForestTile(type), "repeat");
      // Anchor the pattern to the sheet so trees don't "swim" when panning,
      // and scale it only gently with zoom.
      pattern?.setTransform(new DOMMatrix().translateSelf(origin.x, origin.y).scaleSelf(k, k));
      patterns.set(type, pattern);
    }
    tracePath(g, cam, f.points, true);
    g.fillStyle = FOREST_INFO[type].fill;
    g.fill();
    if (pattern) {
      g.fillStyle = pattern;
      g.fill();
    }
    g.strokeStyle = FOREST_EDGE[type];
    g.lineWidth = 1;
    g.stroke();
  }
}

function drawWater(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[]): void {
  for (const f of fs) {
    tracePath(g, cam, f.points, true);
    g.fillStyle = c.water;
    g.fill();
    g.strokeStyle = c.waterEdge;
    g.lineWidth = 1.2;
    g.stroke();
  }
}

function drawContours(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[], withLabels: boolean): void {
  for (const f of fs) {
    const index = (f.elevation ?? 0) % 50 === 0; // every 50 m drawn bolder
    tracePath(g, cam, f.points, false);
    g.strokeStyle = index ? c.contourIndex : c.contour;
    g.lineWidth = index ? 1.6 : 0.9;
    g.stroke();
    if (withLabels) {
      const seg = longestSegment(f.points);
      if (seg && seg.length * cam.scale > 60) {
        const s = cam.toScreen(seg.mid);
        haloText(g, `${f.elevation ?? 0}`, s.x, s.y, "600 10px system-ui, sans-serif", c.contourLabel, readableAngle(seg.angle));
      }
    }
  }
}

/** Largest rivers first, so smaller streams are drawn on top and visibly join them. */
const RIVER_ORDER: RiverClass[] = ["major", "river", "stream"];

function drawRivers(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[]): void {
  if (!fs.length) return;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const cls of RIVER_ORDER) {
    g.strokeStyle = RIVER_INFO[cls].color;
    g.lineWidth = riverPx(cls, cam.scale);
    for (const f of fs) {
      if ((f.riverClass ?? "river") !== cls) continue;
      tracePath(g, cam, f.points, false);
      g.stroke();
    }
  }
  g.restore();
}

/**
 * Call `cb` at points spaced `spacing` metres apart along a polyline,
 * starting `start` metres in. Also passes the unit normal (pointing left of
 * the direction of travel) so symbols can be offset to either side.
 */
function walkAlong(
  pts: readonly Vec[],
  spacing: number,
  start: number,
  cb: (p: Vec, nx: number, ny: number) => void,
): void {
  let next = start;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    while (next <= len) {
      const t = next / len;
      cb({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, nx, ny);
      next += spacing;
    }
    next -= len;
  }
}

/** Widest bands first so a hedge crossing a tree belt stays visible. */
const TREELINE_ORDER: TreelineClass[] = ["belt", "treeline", "hedge"];

function drawTreelines(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[]): void {
  if (!fs.length) return;
  const dot = (x: number, y: number, r: number) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  };
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const cls of TREELINE_ORDER) {
    for (const f of fs) {
      if ((f.treeClass ?? "treeline") !== cls) continue;
      const wpx = treelinePx(cls, cam.scale);

      if (cls === "hedge") {
        // A continuous dark-green line with small bush dots packed along it.
        tracePath(g, cam, f.points, false);
        g.strokeStyle = c.hedge;
        g.lineWidth = Math.max(wpx * 0.6, 1.4);
        g.stroke();
        g.fillStyle = c.hedgeDot;
        g.strokeStyle = c.treelineEdge;
        g.lineWidth = 0.6;
        const r = Math.max(wpx * 0.5, 1.3);
        walkAlong(f.points, Math.max(2.5, 4.5 / cam.scale), 0, (p) => {
          const s = cam.toScreen(p);
          dot(s.x, s.y, r);
        });
      } else if (cls === "treeline") {
        // faint hedge line underneath, then one row of trees
        tracePath(g, cam, f.points, false);
        g.strokeStyle = c.treeline;
        g.globalAlpha = 0.5;
        g.lineWidth = Math.max(1, cam.scale);
        g.stroke();
        g.globalAlpha = 1;

        g.fillStyle = c.treeline;
        g.strokeStyle = c.treelineEdge;
        g.lineWidth = 0.8;
        const r = wpx / 2;
        walkAlong(f.points, Math.max(8, 9 / cam.scale), 0, (p) => {
          const s = cam.toScreen(p);
          dot(s.x, s.y, r);
        });
      } else {
        // A wide light-green band with two staggered rows of larger trees.
        tracePath(g, cam, f.points, false);
        g.strokeStyle = c.beltEdge;
        g.lineWidth = wpx + 1.5;
        g.stroke();
        g.strokeStyle = c.beltFill;
        g.lineWidth = wpx;
        g.stroke();

        g.fillStyle = c.treeline;
        g.strokeStyle = c.treelineEdge;
        g.lineWidth = 0.8;
        const r = Math.max(wpx * 0.2, 2.4);
        const off = wpx * 0.22; // how far each row sits from the centre line (pixels)
        const spacing = Math.max(7, 9 / cam.scale);
        for (const side of [1, -1]) {
          // the second row starts half a gap later: that is the stagger
          walkAlong(f.points, spacing, side === 1 ? 0 : spacing / 2, (p, nx, ny) => {
            const s = cam.toScreen(p);
            dot(s.x + nx * off * side, s.y + ny * off * side, r);
          });
        }
      }
    }
  }
  g.restore();
}

function drawBuildings(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[]): void {
  for (const f of fs) {
    tracePath(g, cam, f.points, true);
    g.fillStyle = c.building;
    g.fill();
    g.strokeStyle = c.buildingEdge;
    g.lineWidth = 1;
    g.stroke();
  }
}

function drawRoads(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[]): void {
  if (!fs.length) return;
  const cls = (f: Feature): RoadClass => f.roadClass ?? "minor";
  const sorted = [...fs].sort((a, b) => ROAD_ORDER.indexOf(cls(a)) - ROAD_ORDER.indexOf(cls(b)));
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";

  // Pass 1: dark outlines ("casings"). Drawing ALL casings before ANY fill
  // makes junctions merge cleanly instead of showing overlapping ends.
  for (const f of sorted) {
    const k = cls(f);
    if (k === "path") continue;
    tracePath(g, cam, f.points, false);
    g.setLineDash(k === "track" ? [6, 4] : []);
    g.strokeStyle = k === "track" ? c.track : c.roadCasing;
    g.lineWidth = roadPx(k, cam.scale) + 2;
    g.stroke();
  }
  g.setLineDash([]);

  // Pass 2: coloured fills, and footpaths as dashed lines.
  for (const f of sorted) {
    const k = cls(f);
    tracePath(g, cam, f.points, false);
    if (k === "path") {
      g.save();
      g.lineCap = "butt";
      g.setLineDash([5, 4]);
      g.strokeStyle = c.path;
      g.lineWidth = roadPx(k, cam.scale);
      g.stroke();
      g.restore();
    } else {
      g.strokeStyle = ROAD_INFO[k].fill;
      g.lineWidth = roadPx(k, cam.scale);
      g.stroke();
    }
  }
  g.restore();
}

/**
 * Map grid. Lines every `gridSpacing` metres (thinned out when zoomed out),
 * every 10th line bolder. Squares are numbered 00, 01, 02... from the
 * bottom-left, like a real map, so players can call out grid references.
 */
function drawGrid(g: CanvasRenderingContext2D, doc: MapDoc, cam: Camera, o: Vec, viewW: number, viewH: number): void {
  const base = doc.gridSpacing;
  const mult = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((m) => base * m * cam.scale >= 16) ?? 1000;
  const step = base * mult;
  const major = base * 10;
  const isMajor = (v: number) => Math.abs(v / major - Math.round(v / major)) < 1e-6;
  const sw = doc.width * cam.scale;
  const sh = doc.height * cam.scale;

  g.save();
  g.lineWidth = 1;
  const nx = Math.floor(doc.width / step + 1e-9);
  for (let i = 0; i <= nx; i++) {
    const sx = Math.round(o.x + i * step * cam.scale) + 0.5;
    g.strokeStyle = isMajor(i * step) ? c.gridMajor : c.grid;
    g.beginPath();
    g.moveTo(sx, o.y);
    g.lineTo(sx, o.y + sh);
    g.stroke();
  }
  const ny = Math.floor(doc.height / step + 1e-9);
  for (let j = 0; j <= ny; j++) {
    const sy = Math.round(o.y + (doc.height - j * step) * cam.scale) + 0.5;
    g.strokeStyle = isMajor(j * step) ? c.gridMajor : c.grid;
    g.beginPath();
    g.moveTo(o.x, sy);
    g.lineTo(o.x + sw, sy);
    g.stroke();
  }

  // Numbers, pinned to the visible edge of the sheet so they stay on screen.
  if (step * cam.scale >= 28) {
    const font = "600 10px system-ui, sans-serif";
    const top = Math.max(o.y, 0) + 10;
    const left = Math.max(o.x, 0) + 14;
    const num = (v: number) => String(Math.round(v / base) % 100).padStart(2, "0");
    for (let i = 1; i < nx + 1; i++) {
      const sx = o.x + i * step * cam.scale;
      if (sx < left + 16 || sx > Math.min(o.x + sw, viewW)) continue;
      haloText(g, num(i * step), sx, top, font, c.gridLabel);
    }
    for (let j = 1; j < ny + 1; j++) {
      const sy = o.y + (doc.height - j * step) * cam.scale;
      if (sy > Math.min(o.y + sh, viewH) || sy < top + 12) continue;
      haloText(g, num(j * step), left, sy, font, c.gridLabel);
    }
  }
  g.restore();
}

/** Names of roads/rivers (along the line) and areas (at the centre). */
function drawNames(g: CanvasRenderingContext2D, cam: Camera, features: readonly Feature[]): void {
  for (const f of features) {
    if (!f.name || f.kind === "label" || f.kind === "contour") continue;
    const geom = KIND_INFO[f.kind].geometry;
    if (geom === "line") {
      const seg = longestSegment(f.points);
      if (!seg) continue;
      const font = f.kind === "river" ? "italic 600 12px Georgia, serif" : "600 11px system-ui, sans-serif";
      g.font = font;
      if (seg.length * cam.scale < g.measureText(f.name).width + 16) continue;
      const s = cam.toScreen(seg.mid);
      haloText(g, f.name, s.x, s.y, font, f.kind === "river" ? c.waterLabel : c.label, readableAngle(seg.angle));
    } else {
      if (f.kind === "building" && cam.scale < 0.8) continue;
      const s = cam.toScreen(centroid(f.points));
      const font = f.kind === "building" ? "600 10px system-ui, sans-serif" : "italic 600 13px Georgia, serif";
      const color = f.kind === "water" ? c.waterLabel : f.kind === "woodland" ? c.woodLabel : c.label;
      haloText(g, f.name, s.x, s.y, font, color);
    }
  }
}

function drawTextLabels(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[]): void {
  for (const f of fs) {
    const px = labelPx(f, cam.scale);
    const p = f.points[0];
    if (px < 5 || !p) continue;
    const s = cam.toScreen(p);
    haloText(g, f.name, s.x, s.y, labelFont(Math.min(px, 400)), c.label, 0, Math.max(2.5, px / 6));
  }
}

// ---------------- Editor overlays ----------------

function drawSelection(g: CanvasRenderingContext2D, cam: Camera, f: Feature, handles: boolean, active: number | null): void {
  g.save();
  g.strokeStyle = c.select;
  g.lineWidth = 2;
  g.setLineDash([6, 4]);
  const geom = KIND_INFO[f.kind].geometry;
  if (geom === "point") {
    const p = f.points[0];
    if (p) {
      const s = cam.toScreen(p);
      const px = Math.max(labelPx(f, cam.scale), 8);
      g.font = labelFont(Math.min(px, 400));
      const tw = g.measureText(f.name || " ").width;
      g.strokeRect(s.x - tw / 2 - 6, s.y - px * 0.7, tw + 12, px * 1.4);
    }
  } else {
    tracePath(g, cam, f.points, geom === "area");
    g.stroke();
  }
  g.setLineDash([]);
  g.lineWidth = 1.5;
  if (handles) {
    f.points.forEach((p, i) => {
      const s = cam.toScreen(p);
      g.fillStyle = i === active ? c.select : c.handle;
      g.fillRect(s.x - 4, s.y - 4, 8, 8);
      g.strokeRect(s.x - 4, s.y - 4, 8, 8);
    });
  }
  g.restore();
}

/** A small rounded "tag" used for live measurements. */
export function drawTag(g: CanvasRenderingContext2D, text: string, x: number, y: number, accent: string = c.draft): void {
  g.save();
  g.font = "600 11px system-ui, sans-serif";
  const w = g.measureText(text).width + 12;
  const h = 20;
  g.fillStyle = "rgba(253, 251, 246, 0.95)";
  g.strokeStyle = accent;
  g.lineWidth = 1;
  g.beginPath();
  g.roundRect(x - w / 2, y - h / 2, w, h, 5);
  g.fill();
  g.stroke();
  g.fillStyle = c.label;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, x, y + 0.5);
  g.restore();
}

/** Smallest 1/2/5 × 10ⁿ value that is at least `raw`. */
function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) {
    if (m * pow >= raw * (1 - 1e-9)) return m * pow;
  }
  return 10 * pow;
}

/** A distance along a ruler: "200 m", "1.2 km". */
function rulerLabel(m: number): string {
  if (m >= 1000) return `${+(m / 1000).toFixed(2)} km`;
  return `${+m.toFixed(1)} m`;
}

export interface RulerOptions {
  color?: string;
  /** Pinned (finished) measurements are drawn slightly faded. */
  subdued?: boolean;
}

/**
 * Draws a measurement with a "ruler feel": the measured line carries
 * graduation ticks like the scale on a ruler. Minor ticks sit at a "nice"
 * round spacing (1, 2 or 5 × 10ⁿ metres, never closer than ~8 px), every
 * 5th tick is longer and labelled with the distance from the start. Ticks
 * are perpendicular to each segment and keep counting across corners. Each
 * leg also gets a tag with its length and compass bearing, and there is a
 * total at the end. Used for the live measurement and for pinned ones.
 */
export function drawRuler(g: CanvasRenderingContext2D, cam: Camera, pts: readonly Vec[], opts: RulerOptions = {}): void {
  const first = pts[0];
  if (!first) return;
  const color = opts.color ?? c.measure;
  g.save();
  g.globalAlpha = opts.subdued ? 0.8 : 1;
  g.setLineDash([]);
  g.lineCap = "round";
  g.lineJoin = "round";

  if (pts.length >= 2) {
    // The line itself, with a pale casing so it reads over any map colour.
    tracePath(g, cam, pts, false);
    g.strokeStyle = "rgba(247, 241, 227, 0.85)";
    g.lineWidth = 5;
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.stroke();

    // Graduation ticks. The cap keeps a huge zoomed-in line from making thousands of ticks.
    const total = polylineLength(pts);
    const minor = niceStep(Math.max(8, (total * cam.scale) / 2500) / cam.scale);
    const minorPath = new Path2D();
    const majorPath = new Path2D();
    const labels: { text: string; x: number; y: number }[] = [];
    let walked = 0; // metres from the start to the beginning of this segment
    let tick = 0; // index of the next tick (its distance is tick × minor)
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const len = dist(a, b);
      if (len === 0) continue;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const nx = uy; // perpendicular, to the left of the direction of travel
      const ny = -ux;
      while (tick * minor <= walked + len + 1e-9) {
        const d = tick * minor;
        const t = Math.min(1, Math.max(0, (d - walked) / len));
        const s = cam.toScreen({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        const isMajor = tick % 5 === 0;
        const L = isMajor ? 10 : 5;
        const path = isMajor ? majorPath : minorPath;
        path.moveTo(s.x, s.y);
        path.lineTo(s.x + nx * L, s.y + ny * L);
        if (isMajor && tick > 0) labels.push({ text: rulerLabel(d), x: s.x + nx * (L + 9), y: s.y + ny * (L + 9) });
        tick++;
      }
      walked += len;
    }
    g.lineCap = "butt";
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.stroke(minorPath);
    g.lineWidth = 1.8;
    g.stroke(majorPath);
    g.lineCap = "round";
    for (const l of labels) haloText(g, l.text, l.x, l.y, "600 10px system-ui, sans-serif", c.label, 0, 3);
  }

  // Corner dots.
  g.fillStyle = c.handle;
  g.strokeStyle = color;
  g.lineWidth = 1.5;
  for (const p of pts) {
    const s = cam.toScreen(p);
    g.beginPath();
    g.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  // Per-leg tags (distance · bearing), placed on the opposite side to the ticks.
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const sa = cam.toScreen(a);
    const sb = cam.toScreen(b);
    const slen = Math.hypot(sb.x - sa.x, sb.y - sa.y);
    if (slen < 1) continue;
    if (slen < 30 && i !== pts.length - 1) continue; // too cramped; the ticks still show it
    const nx = (sb.y - sa.y) / slen;
    const ny = -(sb.x - sa.x) / slen;
    const brg = String(Math.round(bearing(a, b)) % 360).padStart(3, "0");
    drawTag(g, `${formatDistance(dist(a, b))} · ${brg}°`, (sa.x + sb.x) / 2 - nx * 20, (sa.y + sb.y) / 2 - ny * 20, color);
  }
  if (pts.length > 2) {
    const end = cam.toScreen(pts[pts.length - 1]!);
    drawTag(g, `Total ${formatDistance(polylineLength(pts))}`, end.x, end.y + 26, color);
  }
  g.restore();
}

// ---------------- Map furniture (scale bar, north arrow, title) ----------------

/** Scale bar sized to a "nice" round distance (1, 2 or 5 × 10ⁿ metres). */
export function drawScaleBar(g: CanvasRenderingContext2D, cam: Camera, x: number, y: number): void {
  const target = 140 / cam.scale;
  const pow = 10 ** Math.floor(Math.log10(target));
  const n = target / pow;
  const nice = (n >= 5 ? 5 : n >= 2 ? 2 : 1) * pow;
  const px = nice * cam.scale;
  const segs = 4;

  g.save();
  g.fillStyle = "rgba(253, 251, 246, 0.88)";
  g.beginPath();
  g.roundRect(x - 8, y - 8, px + 16 + 40, 36, 6);
  g.fill();
  for (let i = 0; i < segs; i++) {
    g.fillStyle = i % 2 === 0 ? c.sheetBorder : c.paper;
    g.fillRect(x + (i * px) / segs, y, px / segs, 6);
  }
  g.strokeStyle = c.sheetBorder;
  g.lineWidth = 1;
  g.strokeRect(x, y, px, 6);
  g.fillStyle = c.label;
  g.font = "600 10px system-ui, sans-serif";
  g.textBaseline = "top";
  g.textAlign = "left";
  g.fillText("0", x - 2, y + 9);
  g.textAlign = "center";
  g.fillText(formatDistance(nice), x + px, y + 9);
  g.restore();
}

export function drawNorthArrow(g: CanvasRenderingContext2D, x: number, y: number): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = "rgba(253, 251, 246, 0.88)";
  g.beginPath();
  g.arc(0, 0, 20, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = c.sheetBorder;
  g.beginPath();
  g.moveTo(0, -14);
  g.lineTo(7, 8);
  g.lineTo(0, 3);
  g.lineTo(-7, 8);
  g.closePath();
  g.fill();
  g.font = "700 9px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = c.paper;
  g.fillText("N", 0, -2);
  g.restore();
}

export function drawTitleBlock(g: CanvasRenderingContext2D, title: string): void {
  g.save();
  g.font = "700 28px Georgia, serif";
  const w = g.measureText(title).width + 40;
  g.fillStyle = "rgba(253, 251, 246, 0.94)";
  g.strokeStyle = c.sheetBorder;
  g.lineWidth = 2;
  g.fillRect(16, 16, w, 66);
  g.strokeRect(16, 16, w, 66);
  g.fillStyle = c.sheetBorder;
  g.textBaseline = "top";
  g.fillText(title, 36, 24);
  g.font = "600 11px system-ui, sans-serif";
  g.fillStyle = c.gridLabel;
  g.fillText("MADE WITH CARTEX", 36, 60);
  g.restore();
}

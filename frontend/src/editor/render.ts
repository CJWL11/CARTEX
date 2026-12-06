/**
 * render.ts: draws a map onto a <canvas> in topographic style.
 *
 * Layers are painted bottom-to-top, like sheets of tracing paper:
 *
 *   desk → paper sheet → woodland → water → contours → rivers →
 *   tree lines → buildings → roads → grid → names & labels →
 *   sheet border → selection highlight
 *
 * The same function draws the live editor AND the PNG export, so what
 * you see is exactly what you export.
 */
import type { Camera } from "./camera";
import type { ViewOptions } from "./store";
import { palette as c } from "./palette";
import { KIND_INFO, RIVER_WIDTH, ROAD_INFO, type Feature, type FeatureKind, type MapDoc, type RoadClass, type Vec } from "./types";
import { centroid, formatDistance, longestSegment } from "./geometry";

export interface RenderOptions {
  view: ViewOptions;
  selectedId?: string | null;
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

/** Half the drawn width of a line feature, in pixels (used for hit-testing). */
export function lineHalfWidthPx(f: Feature, scale: number): number {
  switch (f.kind) {
    case "road":
      return roadPx(f.roadClass ?? "minor", scale) / 2 + 1;
    case "river":
      return Math.max(RIVER_WIDTH * scale, 1.5) / 2;
    case "treeline":
      return Math.max(2.5 * scale, 2.2);
    default:
      return 1;
  }
}

export const labelPx = (f: Feature, scale: number): number => (f.size ?? 30) * scale;

// ---------------------------------------------------------------------------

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
  } else {
    // The "room": a pool of light in the middle, corners fading into shadow.
    const light = g.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, Math.max(w, h) * 0.8);
    light.addColorStop(0, c.deskLight);
    light.addColorStop(0.55, c.desk);
    light.addColorStop(1, c.deskDark);
    g.fillStyle = light;
  }
  g.fillRect(0, 0, w, h);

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

  if (!opts.forExport && opts.selectedId) {
    const sel = doc.features.find((f) => f.id === opts.selectedId);
    if (sel) drawSelection(g, cam, sel, opts.activeVertex ?? null);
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

let treeTile: HTMLCanvasElement | null = null;
/** A small repeating tile of tree symbols for woodland fill. */
function getTreeTile(): HTMLCanvasElement {
  if (treeTile) return treeTile;
  const t = document.createElement("canvas");
  t.width = t.height = 22;
  const p = t.getContext("2d")!;
  p.fillStyle = c.woodTree;
  const tree = (x: number, y: number) => {
    p.beginPath();
    p.arc(x, y, 2.6, 0, Math.PI * 2);
    p.fill();
    p.fillRect(x - 0.5, y + 2, 1, 3);
  };
  tree(5, 5);
  tree(16, 15);
  treeTile = t;
  return t;
}

function drawWoodland(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[], origin: Vec): void {
  if (!fs.length) return;
  const pattern = g.createPattern(getTreeTile(), "repeat");
  // Anchor the pattern to the sheet so trees don't "swim" when panning.
  pattern?.setTransform(new DOMMatrix().translateSelf(origin.x, origin.y));
  for (const f of fs) {
    tracePath(g, cam, f.points, true);
    g.fillStyle = c.wood;
    g.fill();
    if (pattern) {
      g.fillStyle = pattern;
      g.fill();
    }
    g.strokeStyle = c.woodEdge;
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

function drawRivers(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[]): void {
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = c.river;
  g.lineWidth = Math.max(RIVER_WIDTH * cam.scale, 1.5);
  for (const f of fs) {
    tracePath(g, cam, f.points, false);
    g.stroke();
  }
  g.restore();
}

function drawTreelines(g: CanvasRenderingContext2D, cam: Camera, fs: Feature[]): void {
  const spacing = Math.max(8, 9 / cam.scale); // metres between tree symbols
  const r = Math.max(2.5 * cam.scale, 2.2); // pixel radius
  g.save();
  for (const f of fs) {
    // faint hedge line underneath
    tracePath(g, cam, f.points, false);
    g.strokeStyle = c.treeline;
    g.globalAlpha = 0.5;
    g.lineWidth = Math.max(1, cam.scale);
    g.stroke();
    g.globalAlpha = 1;

    // trees placed every `spacing` metres along the line
    g.fillStyle = c.treeline;
    g.strokeStyle = c.treelineEdge;
    g.lineWidth = 0.8;
    let next = 0;
    for (let i = 1; i < f.points.length; i++) {
      const a = f.points[i - 1]!;
      const b = f.points[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      while (next <= len) {
        const t = len === 0 ? 0 : next / len;
        const s = cam.toScreen({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        g.beginPath();
        g.arc(s.x, s.y, r, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        next += spacing;
      }
      next -= len;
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

function drawSelection(g: CanvasRenderingContext2D, cam: Camera, f: Feature, active: number | null): void {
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
  f.points.forEach((p, i) => {
    const s = cam.toScreen(p);
    g.fillStyle = i === active ? c.select : c.handle;
    g.fillRect(s.x - 4, s.y - 4, 8, 8);
    g.strokeRect(s.x - 4, s.y - 4, 8, 8);
  });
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

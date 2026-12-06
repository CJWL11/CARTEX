/**
 * geometry.ts: maths helpers. Every value is in metres unless noted.
 * These power the distance/area readouts, hit-testing and snapping.
 */
import type { MapDoc, Vec } from "./types";

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

export const roundTo = (v: number, step: number): number => Math.round(v / step) * step;

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Total length of a line (optionally closed back to its start). */
export function polylineLength(pts: readonly Vec[], closed = false): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1]!, pts[i]!);
  if (closed && pts.length > 2) total += dist(pts[pts.length - 1]!, pts[0]!);
  return total;
}

/** Area of a polygon (shoelace formula), always positive. */
export function polygonArea(pts: readonly Vec[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/** Average of the points: good enough to place an area's name. */
export function centroid(pts: readonly Vec[]): Vec {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  const n = Math.max(1, pts.length);
  return { x: x / n, y: y / n };
}

/** Is point p inside the polygon? (ray-casting test) */
export function pointInPolygon(p: Vec, pts: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The segment closest to p. Segment i runs from pts[i] to pts[i+1] (or back to pts[0] if closed). */
export function nearestSegment(p: Vec, pts: readonly Vec[], closed: boolean): { index: number; distance: number } {
  let best = { index: -1, distance: Infinity };
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const d = distToSegment(p, pts[i]!, pts[(i + 1) % pts.length]!);
    if (d < best.distance) best = { index: i, distance: d };
  }
  return best;
}

export function distToPolyline(p: Vec, pts: readonly Vec[], closed: boolean): number {
  if (pts.length === 1) return dist(p, pts[0]!);
  return nearestSegment(p, pts, closed).distance;
}

/** Lock the direction from→to to the nearest `stepDeg` angle (Shift while drawing). */
export function snapAngle(from: Vec, to: Vec, stepDeg = 15): Vec {
  const d = dist(from, to);
  const step = (stepDeg * Math.PI) / 180;
  const angle = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / step) * step;
  return { x: from.x + Math.cos(angle) * d, y: from.y + Math.sin(angle) * d };
}

/** Compass bearing from a to b in degrees (0 = north, 90 = east). */
export function bearing(a: Vec, b: Vec): number {
  const deg = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/** Longest segment of a line: the best place to put its name. */
export function longestSegment(pts: readonly Vec[]): { mid: Vec; angle: number; length: number } | null {
  let best: { mid: Vec; angle: number; length: number } | null = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const length = dist(a, b);
    if (!best || length > best.length) {
      best = { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, angle: Math.atan2(b.y - a.y, b.x - a.x), length };
    }
  }
  return best;
}

export function formatDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  if (m >= 10) return `${Math.round(m)} m`;
  return `${m.toFixed(1)} m`;
}

export function formatArea(m2: number): string {
  if (m2 >= 10_000) return `${(m2 / 10_000).toFixed(2)} ha`;
  return `${Math.round(m2).toLocaleString("en-GB")} m²`;
}

/**
 * Grid reference to 10 m precision, e.g. "034 127".
 * Eastings count from the left edge, northings from the BOTTOM edge.
 */
export function gridRef(doc: MapDoc, p: Vec): string {
  const digits = Math.max(3, String(Math.floor(Math.max(doc.width, doc.height) / 10)).length);
  const e = Math.floor(clamp(p.x, 0, doc.width) / 10);
  const n = Math.floor(clamp(doc.height - p.y, 0, doc.height) / 10);
  return `${String(e).padStart(digits, "0")} ${String(n).padStart(digits, "0")}`;
}

/** An axis-aligned rectangle in metres (x0 <= x1, y0 <= y1). */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const pointInRect = (p: Vec, r: Rect): boolean => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;

/** Does the segment a→b touch the rectangle? (Liang–Barsky line clipping.) */
export function segmentTouchesRect(a: Vec, b: Vec, r: Rect): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - r.x0, r.x1 - a.x, a.y - r.y0, r.y1 - a.y];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i++) {
    const pi = p[i]!;
    const qi = q[i]!;
    if (pi === 0) {
      if (qi < 0) return false; // parallel to this edge and outside it
    } else {
      const t = qi / pi;
      if (pi < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

/** Bounding box of a set of points (null if there are none). */
export function boundsOf(pts: readonly Vec[]): Rect | null {
  const first = pts[0];
  if (!first) return null;
  const r: Rect = { x0: first.x, y0: first.y, x1: first.x, y1: first.y };
  for (const p of pts) {
    r.x0 = Math.min(r.x0, p.x);
    r.y0 = Math.min(r.y0, p.y);
    r.x1 = Math.max(r.x1, p.x);
    r.y1 = Math.max(r.y1, p.y);
  }
  return r;
}

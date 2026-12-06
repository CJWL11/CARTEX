/**
 * hit.ts: "what did the user click on?"
 *
 * When features overlap, the one that is visually on top and smaller wins:
 * a label beats a road, a road beats a building, a building beats the
 * wood it stands in. Also: box-select (featuresInRect).
 */
import type { Camera } from "./camera";
import type { ViewOptions } from "./store";
import { distToPolyline, pointInPolygon, pointInRect, segmentTouchesRect, type Rect } from "./geometry";
import { KIND_INFO, type Feature, type FeatureKind, type MapDoc, type Vec } from "./types";
import { labelFont, labelPx, lineHalfWidthPx } from "./render";

const PRIORITY: Record<FeatureKind, number> = {
  label: 0, road: 1, building: 2, treeline: 3, river: 4, contour: 5, water: 6, woodland: 7,
};

const TOLERANCE_PX = 6;

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string): number {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 10;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

export function hitTest(doc: MapDoc, cam: Camera, screen: Vec, view: ViewOptions): Feature | null {
  const world = cam.toWorld(screen);
  let best: Feature | null = null;

  // Walk backwards: later features are drawn on top.
  for (let i = doc.features.length - 1; i >= 0; i--) {
    const f = doc.features[i]!;
    if (f.kind === "contour" && !view.showContours) continue;
    if (f.kind === "label" && !view.showLabels) continue;
    if (best && PRIORITY[f.kind] >= PRIORITY[best.kind]) continue;
    if (isHit(f, cam, world, screen)) best = f;
  }
  return best;
}

function isHit(f: Feature, cam: Camera, world: Vec, screen: Vec): boolean {
  const geom = KIND_INFO[f.kind].geometry;
  if (geom === "point") {
    const p = f.points[0];
    if (!p) return false;
    const s = cam.toScreen(p);
    const px = Math.max(labelPx(f, cam.scale), 8);
    const halfW = textWidth(f.name || " ", labelFont(Math.min(px, 400))) / 2 + 6;
    return Math.abs(screen.x - s.x) <= halfW && Math.abs(screen.y - s.y) <= px * 0.7;
  }
  if (geom === "area") {
    if (f.points.length >= 3 && pointInPolygon(world, f.points)) return true;
    return distToPolyline(world, f.points, true) * cam.scale <= TOLERANCE_PX;
  }
  const tol = Math.max(lineHalfWidthPx(f, cam.scale), TOLERANCE_PX);
  return distToPolyline(world, f.points, false) * cam.scale <= tol;
}

/**
 * Box select: every feature that TOUCHES the rectangle (in metres).
 * A feature counts if any of its points is inside the box or any of its
 * segments crosses it. Text labels count by their anchor point. Hidden
 * layers (contours / labels switched off) are ignored, like in hitTest.
 */
export function featuresInRect(doc: MapDoc, rect: Rect, view: ViewOptions): Feature[] {
  const out: Feature[] = [];
  for (const f of doc.features) {
    if (f.kind === "contour" && !view.showContours) continue;
    if (f.kind === "label" && !view.showLabels) continue;
    const geom = KIND_INFO[f.kind].geometry;
    if (f.points.some((p) => pointInRect(p, rect))) {
      out.push(f);
      continue;
    }
    if (geom === "point") continue;
    const n = f.points.length;
    const segs = geom === "area" ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      if (segmentTouchesRect(f.points[i]!, f.points[(i + 1) % n]!, rect)) {
        out.push(f);
        break;
      }
    }
  }
  return out;
}

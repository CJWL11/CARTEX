/**
 * camera.ts: converts between MAP space (metres) and SCREEN space (pixels).
 *
 *   screen = (world - cameraTopLeft) * scale
 *
 * `scale` is pixels per metre: 1 means 1 m = 1 px, 0.1 means zoomed out.
 */
import { clamp } from "./geometry";
import type { Vec } from "./types";

export const MIN_SCALE = 0.01;
export const MAX_SCALE = 40;

export class Camera {
  /** World coordinate (metres) shown at the screen's top-left corner. */
  x = 0;
  y = 0;
  /** Pixels per metre. */
  scale = 0.4;

  toScreen(p: Vec): Vec {
    return { x: (p.x - this.x) * this.scale, y: (p.y - this.y) * this.scale };
  }

  toWorld(s: Vec): Vec {
    return { x: s.x / this.scale + this.x, y: s.y / this.scale + this.y };
  }

  /** Zoom by `factor`, keeping the point under the cursor fixed. */
  zoomAt(screenPt: Vec, factor: number): void {
    const before = this.toWorld(screenPt);
    this.scale = clamp(this.scale * factor, MIN_SCALE, MAX_SCALE);
    const after = this.toWorld(screenPt);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
  }

  panBy(dxPx: number, dyPx: number): void {
    this.x -= dxPx / this.scale;
    this.y -= dyPx / this.scale;
  }

  /** Fit a w×h metre sheet into a viewW×viewH pixel view, centred. */
  fit(w: number, h: number, viewW: number, viewH: number, margin = 48): void {
    this.scale = clamp(Math.min((viewW - 2 * margin) / w, (viewH - 2 * margin) / h), MIN_SCALE, MAX_SCALE);
    this.x = w / 2 - viewW / 2 / this.scale;
    this.y = h / 2 - viewH / 2 / this.scale;
  }
}

/**
 * room.ts: the "room" behind the map sheet in the editor.
 *
 * You're standing in a dark teal room that runs off to the left. The wall
 * fills the upper part of the view and the floor meets it along a line that
 * rises toward the left (further away). Skylights out of view above throw
 * two soft, slanted patches of light onto the wall, with a faint glint of
 * each on the floor. Everything is kept dim so it never competes with the map.
 *
 * The picture only depends on the view size, so it is painted once into an
 * offscreen canvas and reused every frame until the editor is resized.
 */
import { palette as c } from "./palette";

let cache: { w: number; h: number; dpr: number; canvas: HTMLCanvasElement } | null = null;

type Pt = readonly [number, number];

/** Light patches on the wall, as fractions of the view: bottom-left, bottom-right, top-right, top-left. */
const WALL_LIGHT: readonly (readonly Pt[])[] = [
  [[0.185, 0.43], [0.3, 0.42], [0.335, 0.14], [0.225, 0.15]],
  [[0.42, 0.47], [0.535, 0.46], [0.565, 0.19], [0.465, 0.2]],
];

/** Faint glints of the same light on the floor, as fractions of the view. */
const FLOOR_GLINT: readonly (readonly Pt[])[] = [
  [[0.1, 0.62], [0.2, 0.6], [0.24, 0.53], [0.16, 0.54]],
  [[0.33, 0.76], [0.45, 0.74], [0.47, 0.64], [0.38, 0.65]],
];

/** Where the floor meets the wall, at a given x fraction (rises to the left). */
const floorY = (fx: number): number => 0.43 + 0.42 * fx + 0.04 * Math.sin(fx * Math.PI);

function poly(g: CanvasRenderingContext2D, pts: readonly Pt[], w: number, h: number): void {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)));
  g.closePath();
}

/** Fill a shape with soft, blurred edges (falls back to plain edges without canvas filters). */
function softFill(g: CanvasRenderingContext2D, pts: readonly Pt[], w: number, h: number, color: string, blur: number): void {
  g.save();
  g.filter = `blur(${blur}px)`;
  g.fillStyle = color;
  poly(g, pts, w, h);
  g.fill();
  g.restore();
}

function paint(w: number, h: number, dpr: number): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * dpr));
  cv.height = Math.max(1, Math.round(h * dpr));
  const g = cv.getContext("2d")!;
  g.scale(dpr, dpr);
  const r = Math.max(w, h);

  // Wall: dark teal, a touch lighter up top where the skylights are.
  const wall = g.createLinearGradient(0, 0, 0, h);
  wall.addColorStop(0, c.deskWallTop);
  wall.addColorStop(1, c.deskWall);
  g.fillStyle = wall;
  g.fillRect(0, 0, w, h);

  // Light reflected on the wall: a wide soft glow, then a crisper core.
  const blur = Math.max(8, r * 0.02);
  for (const pts of WALL_LIGHT) {
    softFill(g, pts, w, h, c.deskLightSoft, blur * 3);
    softFill(g, pts, w, h, c.deskLight, blur);
  }

  // Floor: darker, meeting the wall along a gently curving line.
  g.beginPath();
  g.moveTo(0, floorY(0) * h);
  for (let i = 1; i <= 24; i++) g.lineTo((i / 24) * w, floorY(i / 24) * h);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  const floor = g.createLinearGradient(0, floorY(0) * h, 0, h);
  floor.addColorStop(0, c.deskFloorFar);
  floor.addColorStop(1, c.deskFloor);
  g.fillStyle = floor;
  g.fill();

  // A faint highlight where the floor meets the wall, softened.
  g.save();
  g.filter = "blur(1.5px)";
  g.strokeStyle = c.deskSkirting;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, floorY(0) * h);
  for (let i = 1; i <= 24; i++) g.lineTo((i / 24) * w, floorY(i / 24) * h);
  g.stroke();
  g.restore();

  // The skylight's glint on the floor.
  for (const pts of FLOOR_GLINT) softFill(g, pts, w, h, c.deskLightSoft, blur * 2);

  // Corners fall away into shadow.
  const vignette = g.createRadialGradient(w * 0.45, h * 0.45, Math.min(w, h) * 0.3, w * 0.45, h * 0.45, r * 0.8);
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, c.deskDark);
  g.fillStyle = vignette;
  g.fillRect(0, 0, w, h);
  return cv;
}

/** Draw the room behind the map, filling a w × h (CSS pixel) view. */
export function drawRoom(g: CanvasRenderingContext2D, w: number, h: number): void {
  const dpr = g.getTransform().a || 1;
  if (!cache || cache.w !== w || cache.h !== h || cache.dpr !== dpr) {
    cache = { w, h, dpr, canvas: paint(w, h, dpr) };
  }
  g.drawImage(cache.canvas, 0, 0, w, h);
}

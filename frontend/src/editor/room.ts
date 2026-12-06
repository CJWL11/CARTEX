/**
 * room.ts: the "room" behind the map sheet in the editor.
 *
 * Same design as the home page, in the same dark teal / cream / vermillion
 * palette (no blue): dark teal lit from above with a faint green-tinted
 * glow, a slanted beam of window light crossed by two window bars, and a
 * soft pool of light where it lands. Everything is kept dim so it never
 * competes with the map. (theme.css adds the vignette over the whole page.)
 *
 * The picture only depends on the view size, so it is painted once into an
 * offscreen canvas and reused every frame until the editor is resized.
 */
import { palette as c } from "./palette";

let cache: { w: number; h: number; dpr: number; canvas: HTMLCanvasElement } | null = null;

type Stops = readonly (readonly [number, string])[];

/** Fill the view with a CSS-style "ellipse rx ry at cx cy" radial gradient. */
function ellipse(g: CanvasRenderingContext2D, w: number, h: number, cx: number, cy: number, rx: number, ry: number, stops: Stops): void {
  g.save();
  g.translate(cx, cy);
  g.scale(rx, ry);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [at, col] of stops) gr.addColorStop(at, col);
  g.fillStyle = gr;
  g.fillRect(-cx / rx, -cy / ry, w / rx, h / ry);
  g.restore();
}

/** A CSS-style linear-gradient(<deg>, ...) across the whole view. */
function cssLinear(g: CanvasRenderingContext2D, w: number, h: number, deg: number, stops: Stops): CanvasGradient {
  const a = (deg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const gr = g.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half);
  for (const [at, col] of stops) gr.addColorStop(Math.min(1, Math.max(0, at)), col);
  return gr;
}

const CLEAR = "rgba(0, 0, 0, 0)";

function paint(w: number, h: number, dpr: number): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * dpr));
  cv.height = Math.max(1, Math.round(h * dpr));
  const g = cv.getContext("2d")!;
  g.scale(dpr, dpr);

  // The room: dark teal, lightest up high, corners falling away.
  g.fillStyle = c.roomEdge;
  g.fillRect(0, 0, w, h);
  ellipse(g, w, h, w * 0.5, h * 0.3, w * 1.2, h * 0.95, [[0, c.roomTop], [0.5, c.roomMid], [1, c.roomEdge]]);

  // The floor sinks into shadow toward the bottom.
  const down = g.createLinearGradient(0, 0, 0, h);
  down.addColorStop(0, CLEAR);
  down.addColorStop(0.45, CLEAR);
  down.addColorStop(1, c.roomShade);
  g.fillStyle = down;
  g.fillRect(0, 0, w, h);

  // Faint green-tinted light falling from above.
  ellipse(g, w, h, w * 0.5, -0.08 * h, w * 0.7, h * 0.45, [[0, c.roomLight], [0.7, CLEAR]]);

  // A slanted beam of window light with two window bars, faded out at the
  // top and bottom (painted on its own layer, then masked).
  const beam = document.createElement("canvas");
  beam.width = cv.width;
  beam.height = cv.height;
  const b = beam.getContext("2d")!;
  b.scale(dpr, dpr);
  const B0 = 0.06, B1 = 0.2, B2 = 0.44, B3 = 0.62, M1 = 0.28, M2 = 0.36;
  b.fillStyle = cssLinear(b, w, h, 112, [[B0, CLEAR], [B1, c.roomBeam], [B2, c.roomBeam], [B3, CLEAR]]);
  b.fillRect(0, 0, w, h);
  for (const m of [M1, M2]) {
    b.fillStyle = cssLinear(b, w, h, 112, [[m, CLEAR], [m + 0.004, c.roomBar], [m + 0.014, c.roomBar], [m + 0.018, CLEAR]]);
    b.fillRect(0, 0, w, h);
  }
  b.globalCompositeOperation = "destination-in";
  const fade = b.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, CLEAR);
  fade.addColorStop(0.18, "#000");
  fade.addColorStop(0.6, "#000");
  fade.addColorStop(1, CLEAR);
  b.fillStyle = fade;
  b.fillRect(0, 0, w, h);
  g.drawImage(beam, 0, 0, w, h);

  // The pool of light where the beam lands.
  ellipse(g, w, h, w * 0.66, h * 0.6, w * 0.34, h * 0.4, [[0, c.roomPool], [0.7, CLEAR]]);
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

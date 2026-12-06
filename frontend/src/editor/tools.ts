/**
 * tools.ts: what happens when you click and drag with each tool.
 *
 *   SelectTool    click to select · drag to move · drag handles to reshape
 *   PathTool      click-click-click lines/areas (roads, rivers, woods...)
 *                 and the measuring tape
 *   BuildingTool  drag out a rectangle
 *   LabelTool     click to drop a text label
 *
 * Tools never touch the canvas or DOM directly: they talk to a ToolHost
 * (the Editor), which handles snapping, redraws and the camera.
 */
import type { Camera } from "./camera";
import type { Store } from "./store";
import { palette as c } from "./palette";
import { KIND_INFO, minPoints, newId, type Feature, type FeatureKind, type RoadClass, type Vec } from "./types";
import {
  bearing,
  centroid,
  dist,
  formatArea,
  formatDistance,
  nearestSegment,
  polygonArea,
  polylineLength,
  roundTo,
  snapAngle,
} from "./geometry";
import { drawTag, tracePath } from "./render";
import { hitTest } from "./hit";

export type ToolId =
  | "select"
  | "road"
  | "river"
  | "treeline"
  | "contour"
  | "woodland"
  | "water"
  | "building"
  | "label"
  | "measure";

/** Settings for NEW features, chosen in the Tool panel. */
export interface ToolOptions {
  roadClass: RoadClass;
  contourElevation: number;
  labelSize: number;
}

export interface PointerInfo {
  screen: Vec;
  /** Cursor position in metres, before snapping. */
  raw: Vec;
  shift: boolean;
}

export interface ToolHost {
  readonly store: Store;
  readonly cam: Camera;
  readonly options: ToolOptions;
  readonly snapStep: number;
  activeVertex: number | null;
  render(): void;
  panBy(dxPx: number, dyPx: number): void;
  snap(raw: Vec, excludeId?: string | null, extra?: readonly Vec[]): Vec;
  featureCreated(f: Feature): void;
}

export interface Tool {
  readonly id: ToolId;
  readonly cursor: string;
  down?(e: PointerInfo): void;
  move?(e: PointerInfo): void;
  up?(e: PointerInfo): void;
  dblclick?(e: PointerInfo): void;
  /** Return true if the key was used (stops other shortcuts). */
  key?(ev: KeyboardEvent): boolean;
  cancel?(): void;
  overlay?(g: CanvasRenderingContext2D): void;
}

/** Toolbar order, names, keyboard shortcuts and help text. */
export const TOOL_META: { id: ToolId; label: string; key: string; hint: string }[] = [
  { id: "select", label: "Select", key: "v", hint: "Click to select · drag to move · drag a square handle to reshape · double-click a line to add a point · Delete removes" },
  { id: "road", label: "Road", key: "r", hint: "Click to add points · double-click or Enter to finish · Shift locks angle · Backspace undoes a point" },
  { id: "river", label: "River", key: "s", hint: "Click to add points along the river · double-click or Enter to finish" },
  { id: "treeline", label: "Tree line", key: "h", hint: "Click to draw a hedge or tree line · double-click or Enter to finish" },
  { id: "contour", label: "Contour", key: "c", hint: "Draw a line of equal height · click the first point to close a loop · set the height in the panel" },
  { id: "woodland", label: "Woodland", key: "f", hint: "Click around the edge of the wood · click the first point or press Enter to close" },
  { id: "water", label: "Lake", key: "l", hint: "Click around the shore · click the first point or press Enter to close" },
  { id: "building", label: "Building", key: "b", hint: "Drag to draw a building · hold Shift for a square" },
  { id: "label", label: "Text", key: "t", hint: "Click to place a text label, then type its text in the panel" },
  { id: "measure", label: "Measure", key: "m", hint: "Click points to measure distance & bearing · double-click to finish · Esc clears" },
];

export function createTools(host: ToolHost): Record<ToolId, Tool> {
  return {
    select: new SelectTool(host),
    road: new PathTool("road", host),
    river: new PathTool("river", host),
    treeline: new PathTool("treeline", host),
    contour: new PathTool("contour", host),
    woodland: new PathTool("woodland", host),
    water: new PathTool("water", host),
    building: new BuildingTool(host),
    label: new LabelTool(host),
    measure: new PathTool("measure", host),
  };
}

// ---------------------------------------------------------------------------
// Select / move / reshape
// ---------------------------------------------------------------------------

class SelectTool implements Tool {
  readonly id = "select";
  readonly cursor = "default";
  private mode: "none" | "move" | "vertex" | "pan" = "none";
  private start: Vec = { x: 0, y: 0 };
  private orig: Vec[] = [];
  private vertex = -1;
  private dirty = false;
  private last: Vec = { x: 0, y: 0 };

  constructor(private host: ToolHost) {}

  down(e: PointerInfo): void {
    const { store, cam } = this.host;
    this.dirty = false;

    // 1. Grabbing a handle of the selected feature → reshape.
    const sel = store.selected;
    if (sel) {
      const i = sel.points.findIndex((p) => {
        const s = cam.toScreen(p);
        return Math.abs(s.x - e.screen.x) <= 6 && Math.abs(s.y - e.screen.y) <= 6;
      });
      if (i >= 0) {
        this.mode = "vertex";
        this.vertex = i;
        this.host.activeVertex = i;
        this.host.render();
        return;
      }
    }

    // 2. Clicking a feature → select it and get ready to move it.
    const hit = hitTest(store.doc, cam, e.screen, store.view);
    this.host.activeVertex = null;
    if (hit) {
      store.select(hit.id);
      this.mode = "move";
      this.start = e.raw;
      this.orig = hit.points.map((p) => ({ ...p }));
      return;
    }

    // 3. Empty space → deselect and pan the view.
    store.select(null);
    this.mode = "pan";
    this.last = e.screen;
  }

  move(e: PointerInfo): void {
    const { store, cam } = this.host;
    if (this.mode === "pan") {
      this.host.panBy(e.screen.x - this.last.x, e.screen.y - this.last.y);
      this.last = e.screen;
      return;
    }
    const sel = store.selected;
    if (!sel) return;

    if (this.mode === "vertex") {
      if (!this.dirty) {
        store.checkpoint();
        this.dirty = true;
      }
      sel.points[this.vertex] = this.host.snap(e.raw, sel.id);
      store.changed();
    } else if (this.mode === "move") {
      let dx = e.raw.x - this.start.x;
      let dy = e.raw.y - this.start.y;
      // Ignore tiny jitters so a plain click doesn't nudge things.
      if (!this.dirty && Math.hypot(dx, dy) * cam.scale < 3) return;
      if (!this.dirty) {
        store.checkpoint();
        this.dirty = true;
      }
      if (store.view.snapGrid) {
        dx = roundTo(dx, this.host.snapStep);
        dy = roundTo(dy, this.host.snapStep);
      }
      sel.points = this.orig.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      store.changed();
    }
  }

  up(): void {
    this.mode = "none";
  }

  /** Double-click on a selected line/area edge inserts a new point there. */
  dblclick(e: PointerInfo): void {
    const { store, cam } = this.host;
    const sel = store.selected;
    if (!sel) return;
    const geom = KIND_INFO[sel.kind].geometry;
    if (geom === "point") return;
    const ns = nearestSegment(e.raw, sel.points, geom === "area");
    if (ns.index < 0 || ns.distance * cam.scale > 8) return;
    store.checkpoint();
    sel.points.splice(ns.index + 1, 0, { ...e.raw });
    this.host.activeVertex = ns.index + 1;
    store.changed();
  }

  key(ev: KeyboardEvent): boolean {
    const { store } = this.host;
    const sel = store.selected;
    if (!sel) return false;

    if (ev.key === "Delete" || ev.key === "Backspace") {
      const v = this.host.activeVertex;
      if (v !== null && sel.points.length > minPoints(sel.kind)) {
        // remove just the highlighted point
        store.checkpoint();
        sel.points.splice(v, 1);
        this.host.activeVertex = null;
        store.changed();
      } else {
        store.deleteSelected();
      }
      return true;
    }
    if (ev.key === "Escape") {
      store.select(null);
      return true;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };
    const dir = arrows[ev.key];
    if (dir) {
      const step = ev.shiftKey ? 10 : 1; // metres
      store.checkpoint();
      sel.points = sel.points.map((p) => ({ x: p.x + dir[0] * step, y: p.y + dir[1] * step }));
      store.changed();
      return true;
    }
    return false;
  }

  cancel(): void {
    this.mode = "none";
  }
}

// ---------------------------------------------------------------------------
// Lines, areas and the measuring tape
// ---------------------------------------------------------------------------

type PathKind = "road" | "river" | "treeline" | "contour" | "woodland" | "water" | "measure";

class PathTool implements Tool {
  readonly cursor = "crosshair";
  private pts: Vec[] = [];
  private hover: Vec | null = null;
  /** Measure only: finished measurement stays visible until the next click. */
  private finished = false;

  constructor(
    readonly id: PathKind,
    private host: ToolHost,
  ) {}

  private get isArea(): boolean {
    return this.id === "woodland" || this.id === "water";
  }

  /** Where the next point goes: snapped, or angle-locked with Shift. */
  private point(e: PointerInfo): Vec {
    const last = this.pts[this.pts.length - 1];
    if (e.shift && last) return snapAngle(last, e.raw);
    return this.host.snap(e.raw, null, this.pts);
  }

  down(e: PointerInfo): void {
    if (this.finished) {
      this.pts = [];
      this.finished = false;
    }
    // Clicking the first point again closes the shape.
    const first = this.pts[0];
    if (first && this.pts.length >= (this.isArea ? 3 : 2)) {
      if (dist(this.host.cam.toScreen(first), e.screen) < 10) {
        if (!this.isArea) this.pts.push({ ...first }); // a closed loop (ring road, contour)
        this.finish();
        return;
      }
    }
    this.pts.push(this.point(e));
    this.host.render();
  }

  move(e: PointerInfo): void {
    this.hover = this.finished ? null : this.point(e);
  }

  dblclick(): void {
    this.finish();
  }

  key(ev: KeyboardEvent): boolean {
    if (ev.key === "Enter") {
      this.finish();
      return true;
    }
    if (ev.key === "Escape" && (this.pts.length || this.finished)) {
      this.cancel();
      this.host.render();
      return true;
    }
    if (ev.key === "Backspace" && this.pts.length && !this.finished) {
      this.pts.pop();
      this.host.render();
      return true;
    }
    return false;
  }

  cancel(): void {
    this.pts = [];
    this.hover = null;
    this.finished = false;
  }

  private finish(): void {
    // A double-click also fires two clicks: drop points that landed on top of each other.
    const tol = 3 / this.host.cam.scale;
    const pts = this.pts.filter((p, i) => i === 0 || dist(p, this.pts[i - 1]!) > tol);
    this.hover = null;

    if (this.id === "measure") {
      this.pts = pts.length >= 2 ? pts : [];
      this.finished = pts.length >= 2;
      this.host.render();
      return;
    }

    this.pts = [];
    const kind: FeatureKind = this.id;
    if (pts.length >= minPoints(kind)) {
      const f: Feature = { id: newId(), kind, points: pts, name: "" };
      if (kind === "road") f.roadClass = this.host.options.roadClass;
      if (kind === "contour") f.elevation = this.host.options.contourElevation;
      this.host.store.addFeature(f);
      this.host.featureCreated(f);
    }
    this.host.render();
  }

  overlay(g: CanvasRenderingContext2D): void {
    const cam = this.host.cam;
    const pts = this.hover && !this.finished ? [...this.pts, this.hover] : this.pts;
    if (!pts.length) return;
    const accent = this.id === "measure" ? c.measure : c.draft;

    g.save();
    if (this.isArea && pts.length >= 3) {
      tracePath(g, cam, pts, true);
      g.fillStyle = "rgba(139, 90, 43, 0.12)";
      g.fill();
    }
    g.strokeStyle = accent;
    g.lineWidth = 2;
    g.setLineDash([7, 5]);
    tracePath(g, cam, pts, false);
    g.stroke();
    if (this.isArea && pts.length >= 3) {
      g.globalAlpha = 0.45;
      tracePath(g, cam, [pts[pts.length - 1]!, pts[0]!], false);
      g.stroke();
      g.globalAlpha = 1;
    }
    g.setLineDash([]);
    g.fillStyle = c.handle;
    g.lineWidth = 1.5;
    for (const p of pts) {
      const s = cam.toScreen(p);
      g.beginPath();
      g.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }

    if (this.id === "measure") {
      // every leg: distance + compass bearing, then the running total
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        const m = cam.toScreen({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const brg = String(Math.round(bearing(a, b)) % 360).padStart(3, "0");
        drawTag(g, `${formatDistance(dist(a, b))} · ${brg}°`, m.x, m.y - 14, accent);
      }
      if (pts.length > 2) {
        const end = cam.toScreen(pts[pts.length - 1]!);
        drawTag(g, `Total ${formatDistance(polylineLength(pts))}`, end.x, end.y + 22, accent);
      }
    } else if (pts.length >= 2) {
      const a = pts[pts.length - 2]!;
      const b = pts[pts.length - 1]!;
      const s = cam.toScreen(b);
      const leg = formatDistance(dist(a, b));
      drawTag(g, pts.length > 2 ? `${leg}  ·  total ${formatDistance(polylineLength(pts))}` : leg, s.x, s.y + 24, accent);
      if (this.isArea && pts.length >= 3) {
        const cc = cam.toScreen(centroid(pts));
        drawTag(g, formatArea(polygonArea(pts)), cc.x, cc.y, accent);
      }
    }
    g.restore();
  }
}

// ---------------------------------------------------------------------------
// Buildings: drag a rectangle
// ---------------------------------------------------------------------------

class BuildingTool implements Tool {
  readonly id = "building";
  readonly cursor = "crosshair";
  private start: Vec | null = null;
  private current: Vec | null = null;

  constructor(private host: ToolHost) {}

  down(e: PointerInfo): void {
    this.start = this.host.snap(e.raw);
    this.current = this.start;
  }

  move(e: PointerInfo): void {
    if (!this.start) return;
    let p = this.host.snap(e.raw);
    if (e.shift) {
      const dx = p.x - this.start.x;
      const dy = p.y - this.start.y;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      p = { x: this.start.x + Math.sign(dx || 1) * d, y: this.start.y + Math.sign(dy || 1) * d };
    }
    this.current = p;
  }

  up(): void {
    const a = this.start;
    const b = this.current;
    this.start = this.current = null;
    if (!a || !b) return;
    const x0 = Math.min(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const x1 = Math.max(a.x, b.x);
    const y1 = Math.max(a.y, b.y);
    if (x1 - x0 < 0.5 || y1 - y0 < 0.5) {
      this.host.render();
      return;
    }
    const f: Feature = {
      id: newId(),
      kind: "building",
      name: "",
      points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }],
    };
    this.host.store.addFeature(f);
    this.host.featureCreated(f);
  }

  key(ev: KeyboardEvent): boolean {
    if (ev.key === "Escape" && this.start) {
      this.cancel();
      this.host.render();
      return true;
    }
    return false;
  }

  cancel(): void {
    this.start = this.current = null;
  }

  overlay(g: CanvasRenderingContext2D): void {
    if (!this.start || !this.current) return;
    const cam = this.host.cam;
    const a = cam.toScreen(this.start);
    const b = cam.toScreen(this.current);
    g.save();
    g.fillStyle = "rgba(125, 106, 88, 0.35)";
    g.strokeStyle = c.draft;
    g.lineWidth = 2;
    g.setLineDash([6, 4]);
    g.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    g.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    g.restore();
    const w = Math.abs(this.current.x - this.start.x);
    const h = Math.abs(this.current.y - this.start.y);
    drawTag(g, `${formatDistance(w)} × ${formatDistance(h)}`, (a.x + b.x) / 2, Math.max(a.y, b.y) + 18);
  }
}

// ---------------------------------------------------------------------------
// Text labels
// ---------------------------------------------------------------------------

class LabelTool implements Tool {
  readonly id = "label";
  readonly cursor = "text";

  constructor(private host: ToolHost) {}

  down(e: PointerInfo): void {
    const f: Feature = {
      id: newId(),
      kind: "label",
      name: "Label",
      size: this.host.options.labelSize,
      points: [this.host.snap(e.raw)],
    };
    this.host.store.addFeature(f);
    this.host.featureCreated(f);
  }
}

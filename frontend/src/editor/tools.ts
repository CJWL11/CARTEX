/**
 * tools.ts: what happens when you click and drag with each tool.
 *
 *   SelectTool    click to select (Shift+click adds/removes) · drag empty space
 *                 for a box select · drag to move · drag handles to reshape
 *   PathTool      click-click-click lines/areas (roads, rivers, woods...)
 *                 and the ruler-style measuring tool
 *   BuildingTool  drag out a rectangle
 *   LabelTool     click to drop a text label
 *
 * Every tool except Select returns to Select once it has made something
 * (the Editor does that in featureCreated / pinMeasurement), and a right-click
 * without dragging means "stop" (see Tool.stop).
 *
 * Tools never touch the canvas or DOM directly: they talk to a ToolHost
 * (the Editor), which handles snapping, redraws and the camera.
 */
import type { Camera } from "./camera";
import type { Store } from "./store";
import { palette as c } from "./palette";
import {
  KIND_INFO,
  minPoints,
  newId,
  type Feature,
  type FeatureKind,
  type ForestType,
  type RiverClass,
  type RoadClass,
  type TreelineClass,
  type Vec,
} from "./types";
import { centroid, dist, formatArea, formatDistance, nearestSegment, polygonArea, polylineLength, roundTo, snapAngle } from "./geometry";
import { drawRuler, drawTag, tracePath } from "./render";
import { featuresInRect, hitTest } from "./hit";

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
  forestType: ForestType;
  riverClass: RiverClass;
  treeClass: TreelineClass;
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
  /** How many finished measurements are pinned on the map. */
  readonly measurementCount: number;
  activeVertex: number | null;
  render(): void;
  panBy(dxPx: number, dyPx: number): void;
  snap(raw: Vec, excludeId?: string | null, extra?: readonly Vec[]): Vec;
  /** A tool made a new feature: the editor returns to the Select tool. */
  featureCreated(f: Feature): void;
  /** A measurement was finished: pin it on the map and return to Select. */
  pinMeasurement(pts: Vec[]): void;
  clearMeasurements(): void;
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
  /** Right-click without dragging: finish what is in progress (the editor then switches to Select). */
  stop?(): void;
  overlay?(g: CanvasRenderingContext2D): void;
}

/** Toolbar order, names, number-key shortcuts and help text. */
export const TOOL_META: { id: ToolId; label: string; key: string; hint: string }[] = [
  { id: "select", label: "Select", key: "1", hint: "Click to select · Shift+click adds or removes · drag empty space to box-select · drag to move · right-click clears" },
  { id: "road", label: "Road", key: "2", hint: "Click to add points · double-click, Enter or right-click to finish · Shift locks angle · Backspace undoes a point" },
  { id: "river", label: "River", key: "3", hint: "Click to add points along the river · double-click, Enter or right-click to finish · pick the size in the panel" },
  { id: "treeline", label: "Tree line", key: "4", hint: "Click to draw a hedge, tree line or tree belt · double-click, Enter or right-click to finish" },
  { id: "contour", label: "Contour", key: "5", hint: "Draw a line of equal height · click the first point to close a loop · right-click finishes · set the height in the panel" },
  { id: "woodland", label: "Woodland", key: "6", hint: "Click around the edge of the wood · click the first point, press Enter or right-click to close · pick the wood type in the panel" },
  { id: "water", label: "Lake", key: "7", hint: "Click around the shore · click the first point, press Enter or right-click to close" },
  { id: "building", label: "Building", key: "8", hint: "Drag to draw a building · hold Shift for a square · right-click cancels" },
  { id: "label", label: "Text", key: "9", hint: "Click to place a text label, then type its text in the panel" },
  { id: "measure", label: "Measure", key: "0", hint: "Click points to measure distance & bearing · double-click, Enter or right-click to pin it · Esc clears pinned measurements" },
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
// Select / box select / move / reshape
// ---------------------------------------------------------------------------

class SelectTool implements Tool {
  readonly id = "select";
  readonly cursor = "default";
  private mode: "none" | "move" | "vertex" | "box" = "none";
  private start: Vec = { x: 0, y: 0 };
  /** Original points of every feature being moved, by id. */
  private origs = new Map<string, Vec[]>();
  private vertex = -1;
  private dirty = false;
  /**
   * Pressed (without Shift) on a member of a multi-selection: if the mouse is
   * released without dragging, the selection narrows to just that feature.
   */
  private clickNarrow: string | null = null;
  // Box select, in SCREEN pixels.
  private boxA: Vec = { x: 0, y: 0 };
  private boxB: Vec = { x: 0, y: 0 };
  private boxMoved = false;
  private boxAdd = false;

  constructor(private host: ToolHost) {}

  down(e: PointerInfo): void {
    const { store, cam } = this.host;
    this.dirty = false;
    this.clickNarrow = null;
    this.boxMoved = false;

    // 1. Grabbing a handle of the (single) selected feature → reshape.
    const sel = store.selected;
    if (sel && !e.shift) {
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

    // 2. Clicking a feature.
    const hit = hitTest(store.doc, cam, e.screen, store.view);
    this.host.activeVertex = null;
    if (hit) {
      if (e.shift) {
        store.toggleSelect(hit.id); // Shift+click adds/removes, no dragging
        this.mode = "none";
        return;
      }
      if (!store.isSelected(hit.id)) store.select(hit.id);
      else if (store.selectedIds.length > 1) this.clickNarrow = hit.id;
      // Get ready to move EVERYTHING that is selected.
      this.mode = "move";
      this.start = e.raw;
      this.origs = new Map(store.selectedFeatures.map((f): [string, Vec[]] => [f.id, f.points.map((p) => ({ ...p }))]));
      return;
    }

    // 3. Empty space → start a selection box (it is cleared on release if it was just a click).
    this.mode = "box";
    this.boxA = this.boxB = e.screen;
    this.boxAdd = e.shift;
  }

  move(e: PointerInfo): void {
    const { store, cam } = this.host;

    if (this.mode === "box") {
      this.boxB = e.screen;
      if (!this.boxMoved && dist(this.boxA, this.boxB) > 4) this.boxMoved = true;
      return;
    }

    if (this.mode === "vertex") {
      const sel = store.selected;
      if (!sel) return;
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
      for (const f of store.selectedFeatures) {
        const orig = this.origs.get(f.id);
        if (orig) f.points = orig.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      }
      store.changed(); // ONE undo step for the whole drag (checkpoint taken above)
    }
  }

  up(): void {
    const { store, cam } = this.host;
    if (this.mode === "box") {
      if (!this.boxMoved) {
        if (!this.boxAdd) store.select(null); // a plain click on empty space clears
      } else {
        const a = cam.toWorld(this.boxA);
        const b = cam.toWorld(this.boxB);
        const rect = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
        const ids = featuresInRect(store.doc, rect, store.view).map((f) => f.id);
        store.setSelection(this.boxAdd ? [...store.selectedIds, ...ids] : ids);
      }
    } else if (this.mode === "move" && !this.dirty && this.clickNarrow) {
      store.select(this.clickNarrow); // clicked (not dragged) inside a multi-selection
    }
    this.mode = "none";
    this.clickNarrow = null;
    this.boxMoved = false;
    this.host.render();
  }

  /** Double-click on the edge of the (single) selected line/area inserts a new point there. */
  dblclick(e: PointerInfo): void {
    const { store, cam } = this.host;
    const sel = store.selected; // only when exactly one feature is selected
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

    if (ev.key === "Escape" && this.mode === "box") {
      this.cancel();
      this.host.render();
      return true;
    }

    const sels = store.selectedFeatures;
    if (!sels.length) return false;

    if (ev.key === "Delete" || ev.key === "Backspace") {
      const sel = store.selected;
      const v = this.host.activeVertex;
      if (sel && v !== null && sel.points.length > minPoints(sel.kind)) {
        // remove just the highlighted point
        store.checkpoint();
        sel.points.splice(v, 1);
        this.host.activeVertex = null;
        store.changed();
      } else {
        store.deleteSelected(); // everything selected, one undo step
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
      for (const f of sels) f.points = f.points.map((p) => ({ x: p.x + dir[0] * step, y: p.y + dir[1] * step }));
      store.changed();
      return true;
    }
    return false;
  }

  cancel(): void {
    this.mode = "none";
    this.boxMoved = false;
  }

  /** The selection rectangle: translucent fill, dashed vermillion outline. */
  overlay(g: CanvasRenderingContext2D): void {
    if (this.mode !== "box" || !this.boxMoved) return;
    const x = Math.min(this.boxA.x, this.boxB.x);
    const y = Math.min(this.boxA.y, this.boxB.y);
    const w = Math.abs(this.boxB.x - this.boxA.x);
    const h = Math.abs(this.boxB.y - this.boxA.y);
    g.save();
    g.fillStyle = "rgba(227, 79, 44, 0.12)";
    g.fillRect(x, y, w, h);
    g.strokeStyle = c.select;
    g.lineWidth = 1.5;
    g.setLineDash([6, 4]);
    g.strokeRect(x, y, w, h);
    g.restore();
  }
}

// ---------------------------------------------------------------------------
// Lines, areas and the ruler-style measuring tool
// ---------------------------------------------------------------------------

type PathKind = "road" | "river" | "treeline" | "contour" | "woodland" | "water" | "measure";

class PathTool implements Tool {
  readonly cursor = "crosshair";
  private pts: Vec[] = [];
  private hover: Vec | null = null;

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
    this.hover = this.point(e);
  }

  dblclick(): void {
    this.finish();
  }

  /** Right-click: finish with the nodes already placed (the hover point is never one of them). */
  stop(): void {
    this.finish();
  }

  key(ev: KeyboardEvent): boolean {
    if (ev.key === "Enter") {
      this.finish();
      return true;
    }
    if (ev.key === "Escape") {
      if (this.pts.length) {
        this.cancel();
        this.host.render();
        return true;
      }
      // Nothing in progress: in the Measure tool Esc wipes the pinned measurements.
      if (this.id === "measure" && this.host.measurementCount > 0) {
        this.host.clearMeasurements();
        return true;
      }
      return false; // the editor goes back to Select
    }
    if (ev.key === "Backspace" && this.pts.length) {
      this.pts.pop();
      this.host.render();
      return true;
    }
    return false;
  }

  cancel(): void {
    this.pts = [];
    this.hover = null;
  }

  private finish(): void {
    // A double-click also fires two clicks: drop points that landed on top of each other.
    const tol = 3 / this.host.cam.scale;
    const pts = this.pts.filter((p, i) => i === 0 || dist(p, this.pts[i - 1]!) > tol);
    this.pts = [];
    this.hover = null;

    if (this.id === "measure") {
      // Pinned measurements are an editor overlay, not part of the map file.
      if (pts.length >= 2) this.host.pinMeasurement(pts);
      this.host.render();
      return;
    }

    const kind: FeatureKind = this.id;
    if (pts.length >= minPoints(kind)) {
      const f: Feature = { id: newId(), kind, points: pts, name: "" };
      const o = this.host.options;
      if (kind === "road") f.roadClass = o.roadClass;
      if (kind === "river") f.riverClass = o.riverClass;
      if (kind === "treeline") f.treeClass = o.treeClass;
      if (kind === "woodland") f.forestType = o.forestType;
      if (kind === "contour") f.elevation = o.contourElevation;
      this.host.store.addFeature(f);
      this.host.featureCreated(f); // switches back to Select with f selected
    }
    this.host.render();
  }

  overlay(g: CanvasRenderingContext2D): void {
    const cam = this.host.cam;
    const pts = this.hover ? [...this.pts, this.hover] : this.pts;
    if (!pts.length) return;

    if (this.id === "measure") {
      drawRuler(g, cam, pts, { color: c.measure });
      return;
    }

    const accent = c.draft;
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

    if (pts.length >= 2) {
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

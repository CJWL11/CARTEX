/**
 * editor.ts: connects the canvas, the mouse/keyboard and the tools.
 *
 * Responsibilities:
 *   - sizing the canvas (sharp on high-DPI screens)
 *   - turning mouse events into map coordinates and passing them to the tool
 *   - panning (right/middle drag, or Space + drag) and zooming (wheel)
 *   - right-click WITHOUT dragging = "stop" (finish the shape, back to Select)
 *   - snapping points to existing points or the grid
 *   - copy / cut / paste / duplicate of the selection
 *   - pinned (finished) measurements: an editor-only overlay, not map data
 *   - redrawing at most once per animation frame
 */
import { Camera } from "./camera";
import type { Store } from "./store";
import { palette } from "./palette";
import { boundsOf, clamp, dist, roundTo } from "./geometry";
import { readClipboard, writeClipboard } from "./clipboard";
import { drawNorthArrow, drawRuler, drawScaleBar, renderMap } from "./render";
import { TOOL_META, createTools, type PointerInfo, type Tool, type ToolHost, type ToolId, type ToolOptions } from "./tools";
import { newId, type Feature, type Vec } from "./types";

const SNAP_PX = 10;
/** A right-button press that moves further than this (pixels) is a pan, not a "stop" click. */
const STOP_MOVE_PX = 4;
/** Pasted / duplicated copies are shifted by this many metres so they don't hide the originals. */
const PASTE_OFFSET = 20;

export class Editor implements ToolHost {
  readonly cam = new Camera();
  readonly options: ToolOptions = {
    roadClass: "minor",
    forestType: "deciduous",
    riverClass: "river",
    treeClass: "treeline",
    contourElevation: 50,
    labelSize: 30,
  };
  activeVertex: number | null = null;
  tool: Tool;

  // Hooks the UI layer plugs into.
  onToolChange: (id: ToolId) => void = () => {};
  onCursor: (world: Vec | null) => void = () => {};
  onZoom: () => void = () => {};
  onFeatureCreated: (f: Feature) => void = () => {};
  onMeasurementsChange: () => void = () => {};

  private readonly g: CanvasRenderingContext2D;
  private readonly tools: Record<ToolId, Tool>;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frame = 0;
  private fitted = false;
  private spaceDown = false;
  private panLast: Vec | null = null;
  /** Right button is down and hasn't moved far yet: it may still turn out to be a "stop" click. */
  private stopStart: Vec | null = null;
  private snapMark: Vec | null = null;
  private lastSelection = "";
  /** Finished measurements (editor-only overlay: not saved, not exported, not undoable). */
  private measurements: Vec[][] = [];
  /** Where the mouse is over the canvas, in metres (null when it is elsewhere). */
  private mouseWorld: Vec | null = null;
  /** How many times in a row we've pasted without moving the mouse. */
  private pasteStep = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly store: Store,
  ) {
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Your browser does not support canvas drawing.");
    this.g = g;
    this.tools = createTools(this);
    this.tool = this.tools.select;

    // Map labels use the DM Mono web font; redraw once it has loaded.
    document.fonts?.load(`500 12px "DM Mono"`).then(() => this.render(), () => {});

    store.subscribe(() => {
      const key = store.selectedIds.join(",");
      if (key !== this.lastSelection) {
        this.lastSelection = key;
        this.activeVertex = null;
      }
      this.render();
    });

    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bindEvents();
  }

  // ---------------- ToolHost ----------------

  get snapStep(): number {
    return this.store.doc.gridSpacing / 10;
  }

  render(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  panBy(dx: number, dy: number): void {
    this.cam.panBy(dx, dy);
    this.render();
  }

  /**
   * Snap a point: first to a nearby existing point (so roads join up),
   * otherwise to the grid if enabled. Always kept on the sheet.
   */
  snap(raw: Vec, excludeId: string | null = null, extra: readonly Vec[] = []): Vec {
    const { doc, view } = this.store;
    this.snapMark = null;
    let out: Vec = { ...raw };

    let best: Vec | undefined;
    if (view.snapPoints) {
      let bestD = SNAP_PX / this.cam.scale;
      for (const f of doc.features) {
        if (f.id === excludeId) continue;
        for (const p of f.points) {
          const d = Math.hypot(p.x - raw.x, p.y - raw.y);
          if (d < bestD) {
            bestD = d;
            best = p;
          }
        }
      }
      for (const p of extra) {
        const d = Math.hypot(p.x - raw.x, p.y - raw.y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
    }

    if (best) {
      out = { x: best.x, y: best.y };
      this.snapMark = out;
    } else if (view.snapGrid) {
      out = { x: roundTo(raw.x, this.snapStep), y: roundTo(raw.y, this.snapStep) };
    }
    return { x: clamp(out.x, 0, doc.width), y: clamp(out.y, 0, doc.height) };
  }

  /** A tool finished creating a feature (already added + selected): back to Select. */
  featureCreated(f: Feature): void {
    this.setTool("select");
    this.onFeatureCreated(f);
  }

  get measurementCount(): number {
    return this.measurements.length;
  }

  /** Keep a finished measurement visible on the map and return to Select. */
  pinMeasurement(pts: Vec[]): void {
    this.measurements.push(pts.map((p) => ({ ...p })));
    this.onMeasurementsChange();
    this.setTool("select");
  }

  clearMeasurements(): void {
    if (!this.measurements.length) return;
    this.measurements = [];
    this.onMeasurementsChange();
    this.render();
  }

  // ---------------- Copy / paste ----------------

  /** Ctrl+C: remember the selected features. Returns false if nothing is selected. */
  copySelection(): boolean {
    const fs = this.store.selectedFeatures;
    if (!fs.length) return false;
    writeClipboard(fs);
    this.pasteStep = 0;
    return true;
  }

  /** Ctrl+X: copy, then delete (one undo step). */
  cutSelection(): void {
    if (this.copySelection()) this.store.deleteSelected();
  }

  /**
   * Ctrl+V: paste the copied features with NEW ids. With the mouse over the
   * canvas the group's centre lands on the cursor (grid-snapped if snapping is
   * on); otherwise it is offset 20 m from the originals. Pasting again without
   * moving the mouse steps a further 20 m each time so copies don't stack.
   */
  paste(): void {
    const src = readClipboard();
    const box = boundsOf(src.flatMap((f) => f.points));
    if (!box) return;
    const step = this.pasteStep++;
    let dx: number;
    let dy: number;
    const m = this.mouseWorld;
    if (m) {
      const snap = this.store.view.snapGrid;
      const target = snap ? { x: roundTo(m.x, this.snapStep), y: roundTo(m.y, this.snapStep) } : m;
      dx = target.x - (box.x0 + box.x1) / 2 + step * PASTE_OFFSET;
      dy = target.y - (box.y0 + box.y1) / 2 + step * PASTE_OFFSET;
    } else {
      dx = dy = (step + 1) * PASTE_OFFSET;
    }
    this.insertCopies(src, dx, dy);
  }

  /** Ctrl+D / Duplicate button: copy the selection in place, offset 20 m. */
  duplicateSelection(): void {
    const fs = this.store.selectedFeatures;
    if (fs.length) this.insertCopies(fs, PASTE_OFFSET, PASTE_OFFSET);
  }

  /** Clone features (new ids), shift them, keep them on the sheet, add as ONE undo step and select them. */
  private insertCopies(src: readonly Feature[], dx: number, dy: number): void {
    const { width, height } = this.store.doc;
    const copies = src.map(
      (f): Feature => ({
        ...f,
        id: newId(),
        points: f.points.map((p) => ({ x: clamp(p.x + dx, 0, width), y: clamp(p.y + dy, 0, height) })),
      }),
    );
    if (this.store.addFeatures(copies) > 0 && this.tool.id !== "select") this.setTool("select");
  }

  /** Right-click without dragging. */
  private stopClick(): void {
    if (this.tool.id === "select") {
      this.store.select(null);
      return;
    }
    const before = this.tool;
    before.stop?.(); // finishing may already have switched to Select
    if (this.tool === before) this.setTool("select");
  }

  // ---------------- Public controls ----------------

  setTool(id: ToolId): void {
    this.tool.cancel?.();
    this.tool = this.tools[id];
    this.canvas.style.cursor = this.tool.cursor;
    this.onToolChange(id);
    this.render();
  }

  fitToSheet(): void {
    if (!this.width) return;
    this.cam.fit(this.store.doc.width, this.store.doc.height, this.width, this.height);
    this.render();
    this.onZoom();
  }

  zoomBy(factor: number): void {
    this.cam.zoomAt({ x: this.width / 2, y: this.height / 2 }, factor);
    this.render();
    this.onZoom();
  }

  // ---------------- Drawing ----------------

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.dpr = window.devicePixelRatio || 1;
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    if (!this.fitted) {
      this.fitted = true;
      this.fitToSheet();
    }
    this.draw(); // immediately, to avoid a blank flash while resizing
  }

  private draw(): void {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    renderMap(g, this.store.doc, this.cam, this.width, this.height, {
      view: this.store.view,
      selectedIds: this.store.selectedIds,
      activeVertex: this.activeVertex,
    });
    // Pinned measurements sit above the map, a little faded.
    for (const pts of this.measurements) drawRuler(g, this.cam, pts, { color: palette.measure, subdued: true });
    this.tool.overlay?.(g);
    if (this.snapMark) {
      const s = this.cam.toScreen(this.snapMark);
      g.save();
      g.strokeStyle = palette.select;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(s.x, s.y, 7, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    // The scale bar's backing card starts 8 px left of / above x,y and ends 28 px below y:
    // 24 / height-44 puts the card 16 px from the canvas' left and bottom edges.
    // (The rail and panel are separate flex columns, so the canvas' own edge is the visible edge.)
    drawScaleBar(g, this.cam, 24, this.height - 44);
    drawNorthArrow(g, this.width - 36, 36);
  }

  // ---------------- Input ----------------

  private info(ev: MouseEvent): PointerInfo {
    const r = this.canvas.getBoundingClientRect();
    const screen = { x: ev.clientX - r.left, y: ev.clientY - r.top };
    return { screen, raw: this.cam.toWorld(screen), shift: ev.shiftKey };
  }

  private bindEvents(): void {
    const cv = this.canvas;

    cv.addEventListener("pointerdown", (ev) => {
      cv.focus();
      const e = this.info(ev);
      // Right button: a "stop" click, unless the mouse moves (then it becomes a pan; see pointermove).
      if (ev.button === 2) {
        ev.preventDefault();
        cv.setPointerCapture(ev.pointerId);
        this.stopStart = e.screen;
        return;
      }
      // Middle button, or Space + left button: pan the view straight away.
      if (ev.button === 1 || (ev.button === 0 && this.spaceDown)) {
        ev.preventDefault();
        cv.setPointerCapture(ev.pointerId);
        this.panLast = e.screen;
        cv.style.cursor = "grabbing";
        return;
      }
      if (ev.button !== 0) return;
      cv.setPointerCapture(ev.pointerId);
      this.tool.down?.(e);
    });

    cv.addEventListener("pointermove", (ev) => {
      const e = this.info(ev);
      this.onCursor(e.raw);
      this.mouseWorld = e.raw;
      this.pasteStep = 0; // moving the mouse restarts the paste offset
      this.snapMark = null;
      if (this.stopStart) {
        if (dist(e.screen, this.stopStart) <= STOP_MOVE_PX) return; // still just a click
        this.panLast = this.stopStart; // moved far enough: this is a pan
        this.stopStart = null;
        cv.style.cursor = "grabbing";
      }
      if (this.panLast) {
        this.panBy(e.screen.x - this.panLast.x, e.screen.y - this.panLast.y);
        this.panLast = e.screen;
        return;
      }
      this.tool.move?.(e);
      this.render();
    });

    const release = (ev: PointerEvent) => {
      if (this.stopStart) {
        this.stopStart = null;
        if (ev.type === "pointerup") this.stopClick(); // (a cancelled pointer is not a click)
        return;
      }
      if (this.panLast) {
        this.panLast = null;
        cv.style.cursor = this.spaceDown ? "grab" : this.tool.cursor;
        return;
      }
      this.tool.up?.(this.info(ev));
    };
    cv.addEventListener("pointerup", release);
    cv.addEventListener("pointercancel", release);

    cv.addEventListener("pointerleave", () => {
      this.onCursor(null);
      this.mouseWorld = null;
      this.snapMark = null;
      this.render();
    });

    cv.addEventListener("dblclick", (ev) => this.tool.dblclick?.(this.info(ev)));
    cv.addEventListener("contextmenu", (ev) => ev.preventDefault());

    cv.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const delta = ev.deltaMode === 1 ? ev.deltaY * 40 : ev.deltaY; // lines → pixels (Firefox)
        this.cam.zoomAt(this.info(ev).screen, Math.exp(-delta * 0.0015));
        this.render();
        this.onZoom();
      },
      { passive: false },
    );

    window.addEventListener("keydown", (ev) => this.onKeyDown(ev));
    window.addEventListener("keyup", (ev) => {
      if (ev.code === "Space") {
        this.spaceDown = false;
        cv.style.cursor = this.tool.cursor;
      }
    });
  }

  private onKeyDown(ev: KeyboardEvent): void {
    // Don't hijack typing in the side panel.
    const t = ev.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;

    const mod = ev.ctrlKey || ev.metaKey;
    const key = ev.key.toLowerCase();
    if (mod && key === "z") {
      ev.preventDefault();
      if (ev.shiftKey) this.store.redo();
      else this.store.undo();
      return;
    }
    if (mod && key === "y") {
      ev.preventDefault();
      this.store.redo();
      return;
    }
    // Selection shortcuts: Ctrl+A select all, C copy, X cut, V paste, D duplicate.
    if (mod && !ev.altKey && !ev.shiftKey) {
      const hasSel = this.store.selectedIds.length > 0;
      if (key === "a") {
        ev.preventDefault();
        this.store.selectAll();
      } else if (key === "c" && hasSel) {
        ev.preventDefault();
        this.copySelection();
      } else if (key === "x" && hasSel) {
        ev.preventDefault();
        this.cutSelection();
      } else if (key === "v") {
        ev.preventDefault();
        this.paste();
      } else if (key === "d" && hasSel) {
        ev.preventDefault(); // (the browser would bookmark the page)
        this.duplicateSelection();
      }
      return;
    }
    if (mod || ev.altKey) return;

    if (ev.code === "Space") {
      ev.preventDefault();
      if (!this.spaceDown) {
        this.spaceDown = true;
        this.canvas.style.cursor = "grab";
      }
      return;
    }

    if (this.tool.key?.(ev)) {
      ev.preventDefault();
      return;
    }

    if (ev.key === "Escape") {
      this.setTool("select");
      return;
    }
    if (key === "+" || key === "=") return this.zoomBy(1.25);
    if (key === "-" || key === "_") return this.zoomBy(0.8);
    if (ev.key === "Home") {
      ev.preventDefault();
      return this.fitToSheet();
    }

    // Number keys 1-9, 0 pick the tools (in toolbar order).
    const meta = TOOL_META.find((m) => m.key === ev.key);
    if (meta) this.setTool(meta.id);
  }
}

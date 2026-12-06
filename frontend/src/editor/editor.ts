/**
 * editor.ts: connects the canvas, the mouse/keyboard and the tools.
 *
 * Responsibilities:
 *   - sizing the canvas (sharp on high-DPI screens)
 *   - turning mouse events into map coordinates and passing them to the tool
 *   - panning (right/middle drag, or Space + drag) and zooming (wheel)
 *   - snapping points to existing points or the grid
 *   - redrawing at most once per animation frame
 */
import { Camera } from "./camera";
import type { Store } from "./store";
import { palette } from "./palette";
import { clamp, roundTo } from "./geometry";
import { drawNorthArrow, drawScaleBar, renderMap } from "./render";
import { TOOL_META, createTools, type PointerInfo, type Tool, type ToolHost, type ToolId, type ToolOptions } from "./tools";
import type { Feature, Vec } from "./types";

const SNAP_PX = 10;

export class Editor implements ToolHost {
  readonly cam = new Camera();
  readonly options: ToolOptions = { roadClass: "minor", contourElevation: 50, labelSize: 30 };
  activeVertex: number | null = null;
  tool: Tool;

  // Hooks the UI layer plugs into.
  onToolChange: (id: ToolId) => void = () => {};
  onCursor: (world: Vec | null) => void = () => {};
  onZoom: () => void = () => {};
  onFeatureCreated: (f: Feature) => void = () => {};

  private readonly g: CanvasRenderingContext2D;
  private readonly tools: Record<ToolId, Tool>;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frame = 0;
  private fitted = false;
  private spaceDown = false;
  private panLast: Vec | null = null;
  private snapMark: Vec | null = null;
  private lastSelected: string | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly store: Store,
  ) {
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Your browser does not support canvas drawing.");
    this.g = g;
    this.tools = createTools(this);
    this.tool = this.tools.select;

    store.subscribe(() => {
      if (store.selectedId !== this.lastSelected) {
        this.lastSelected = store.selectedId;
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

  featureCreated(f: Feature): void {
    this.onFeatureCreated(f);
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
      selectedId: this.store.selectedId,
      activeVertex: this.activeVertex,
    });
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
    drawScaleBar(g, this.cam, 18, this.height - 70);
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
      // Right/middle button, or Space + left button: pan the view.
      if (ev.button === 1 || ev.button === 2 || (ev.button === 0 && this.spaceDown)) {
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
      this.snapMark = null;
      if (this.panLast) {
        this.panBy(e.screen.x - this.panLast.x, e.screen.y - this.panLast.y);
        this.panLast = e.screen;
        return;
      }
      this.tool.move?.(e);
      this.render();
    });

    const release = (ev: PointerEvent) => {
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
    if (key === "0") return this.fitToSheet();

    const meta = TOOL_META.find((m) => m.key === key);
    if (meta) this.setTool(meta.id);
  }
}

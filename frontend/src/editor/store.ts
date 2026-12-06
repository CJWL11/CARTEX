/**
 * store.ts: holds the map being edited, plus undo/redo and autosave.
 *
 * Every change follows the same pattern:
 *   store.checkpoint();   // 1. remember the current state for Undo
 *   ...modify store.doc   // 2. change it
 *   store.changed();      // 3. tell the UI to redraw + schedule autosave
 *
 * Autosave writes to the browser's localStorage, so work survives a
 * refresh or a closed tab, with no server needed.
 */
import { LIMITS, createEmptyDoc, type Feature, type MapDoc } from "./types";
import { parseDoc } from "./validate";
import { createSampleDoc } from "./sample";

const DOC_KEY = "cartex:autosave:v1";
const VIEW_KEY = "cartex:view:v1";
const MAX_UNDO = 200;

/** Display & snapping preferences (not part of the map file). */
export interface ViewOptions {
  showGrid: boolean;
  showContours: boolean;
  showLabels: boolean;
  snapPoints: boolean;
  snapGrid: boolean;
}

const DEFAULT_VIEW: ViewOptions = {
  showGrid: true,
  showContours: true,
  showLabels: true,
  snapPoints: true,
  snapGrid: false,
};

export class Store {
  doc: MapDoc;
  view: ViewOptions;
  /** Ids of the selected features (document order is NOT implied; see selectedFeatures). */
  selectedIds: string[] = [];
  /** Called after each autosave attempt. */
  onAutosave: (ok: boolean) => void = () => {};

  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners = new Set<() => void>();
  private saveTimer: number | undefined;

  constructor() {
    // First visit: show a sample map so there's something to explore.
    this.doc = loadDoc() ?? createSampleDoc();
    this.view = loadView();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  /** The selected feature, but ONLY when exactly one is selected. */
  get selected(): Feature | undefined {
    const id = this.selectedIds.length === 1 ? this.selectedIds[0] : undefined;
    return id ? this.doc.features.find((f) => f.id === id) : undefined;
  }

  /** Every selected feature, in document (drawing) order. */
  get selectedFeatures(): Feature[] {
    if (!this.selectedIds.length) return [];
    const ids = new Set(this.selectedIds);
    return this.doc.features.filter((f) => ids.has(f.id));
  }

  isSelected(id: string): boolean {
    return this.selectedIds.includes(id);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  // ---- change tracking ----

  snapshot(): string {
    return JSON.stringify(this.doc);
  }

  pushUndo(snapshot: string): void {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  checkpoint(): void {
    this.pushUndo(this.snapshot());
  }

  changed(): void {
    this.emit();
    this.scheduleSave();
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (prev === undefined) return;
    this.redoStack.push(this.snapshot());
    this.doc = JSON.parse(prev) as MapDoc;
    this.fixSelection();
    this.changed();
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (next === undefined) return;
    this.undoStack.push(this.snapshot());
    this.doc = JSON.parse(next) as MapDoc;
    this.fixSelection();
    this.changed();
  }

  // ---- common edits ----

  /** Select exactly one feature (or nothing, with null). */
  select(id: string | null): void {
    this.setSelection(id ? [id] : []);
  }

  /** Replace the whole selection. Only redraws if it really changed. */
  setSelection(ids: readonly string[]): void {
    const next = [...new Set(ids)];
    if (next.length === this.selectedIds.length && next.every((id, i) => id === this.selectedIds[i])) return;
    this.selectedIds = next;
    this.emit();
  }

  /** Shift+click: add the feature if it isn't selected, remove it if it is. */
  toggleSelect(id: string): void {
    this.setSelection(this.isSelected(id) ? this.selectedIds.filter((x) => x !== id) : [...this.selectedIds, id]);
  }

  selectAll(): void {
    this.setSelection(this.doc.features.map((f) => f.id));
  }

  addFeature(f: Feature): void {
    this.checkpoint();
    this.doc.features.push(f);
    this.selectedIds = [f.id];
    this.changed();
  }

  /**
   * Add several features as ONE undo step and select them (paste, duplicate).
   * Returns how many were added (fewer if the map would exceed its size limit).
   */
  addFeatures(fs: readonly Feature[]): number {
    const room = Math.max(0, LIMITS.maxFeatures - this.doc.features.length);
    const add = fs.slice(0, room);
    if (!add.length) return 0;
    this.checkpoint();
    this.doc.features.push(...add);
    this.selectedIds = add.map((f) => f.id);
    this.changed();
    return add.length;
  }

  /** Delete everything selected as ONE undo step. */
  deleteSelected(): void {
    if (!this.selectedIds.length) return;
    const ids = new Set(this.selectedIds);
    this.checkpoint();
    this.doc.features = this.doc.features.filter((f) => !ids.has(f.id));
    this.selectedIds = [];
    this.changed();
  }

  /** Swap in a whole new map (New / Open). Undoable. */
  replaceDoc(doc: MapDoc): void {
    this.checkpoint();
    this.doc = doc;
    this.selectedIds = [];
    this.changed();
  }

  newDoc(): void {
    this.replaceDoc(createEmptyDoc());
  }

  setView(patch: Partial<ViewOptions>): void {
    Object.assign(this.view, patch);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(this.view));
    } catch {
      /* storage unavailable: preferences just won't persist */
    }
    this.emit();
  }

  /** After undo/redo: forget selected ids whose features no longer exist. */
  private fixSelection(): void {
    if (!this.selectedIds.length) return;
    const alive = new Set(this.doc.features.map((f) => f.id));
    this.selectedIds = this.selectedIds.filter((id) => alive.has(id));
  }

  /** Debounced: saves 0.6 s after the last change, not on every mouse move. */
  private scheduleSave(): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(DOC_KEY, this.snapshot());
        this.onAutosave(true);
      } catch {
        this.onAutosave(false); // e.g. storage full or disabled
      }
    }, 600);
  }
}

function loadDoc(): MapDoc | null {
  try {
    const s = localStorage.getItem(DOC_KEY);
    return s ? parseDoc(JSON.parse(s)) : null;
  } catch {
    return null; // corrupt or unreadable autosave: start fresh rather than crash
  }
}

function loadView(): ViewOptions {
  try {
    const s = localStorage.getItem(VIEW_KEY);
    const raw: unknown = s ? JSON.parse(s) : {};
    const view = { ...DEFAULT_VIEW };
    if (raw && typeof raw === "object") {
      for (const key of Object.keys(DEFAULT_VIEW) as (keyof ViewOptions)[]) {
        const v = (raw as Record<string, unknown>)[key];
        if (typeof v === "boolean") view[key] = v;
      }
    }
    return view;
  } catch {
    return { ...DEFAULT_VIEW };
  }
}

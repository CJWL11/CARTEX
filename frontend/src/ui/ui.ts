/**
 * ui.ts: wires the HTML around the canvas: toolbar, side panel, top bar
 * and status bar.
 *
 * SECURITY: map names and text come from users (and from opened files).
 * They are only ever written with `textContent` / `.value`, never
 * `innerHTML`, so a malicious file can't inject scripts into the page.
 */
import { api, API_ENABLED, ApiError, type MapSummary } from "../api/client";
import type { Editor } from "../editor/editor";
import type { Store } from "../editor/store";
import { TOOL_META, type ToolId } from "../editor/tools";
import {
  FEATURE_KINDS,
  FOREST_INFO,
  FOREST_TYPES,
  KIND_INFO,
  LIMITS,
  RIVER_CLASSES,
  RIVER_INFO,
  ROAD_CLASSES,
  ROAD_INFO,
  TREELINE_CLASSES,
  TREELINE_INFO,
  type Feature,
  type FeatureKind,
  type ForestType,
  type RiverClass,
  type RoadClass,
  type TreelineClass,
} from "../editor/types";
import { clamp, formatArea, formatDistance, gridRef, polygonArea, polylineLength } from "../editor/geometry";
import { exportJson, exportPng, importJson } from "../editor/io";
import { parseDoc } from "../editor/validate";
import { button, byId, el, field } from "../shared/dom";
import { session } from "../shared/session";
import { openAuthDialog } from "../shared/dialogs";
import { ICONS } from "./icons";

type StatusKind = "ok" | "error" | "info";
type SetStatus = (text: string, kind?: StatusKind) => void;

/**
 * Which saved map (in the user's account) the editor is working on.
 * null = not saved to the account yet; Save will create a new one.
 */
const SERVER_ID_KEY = "cartex:serverMapId";
const cloud = {
  get id(): string | null {
    try {
      return localStorage.getItem(SERVER_ID_KEY);
    } catch {
      return null;
    }
  },
  set id(v: string | null) {
    try {
      if (v) localStorage.setItem(SERVER_ID_KEY, v);
      else localStorage.removeItem(SERVER_ID_KEY);
    } catch {
      /* ignore */
    }
  },
};

export function mountUi(editor: Editor, store: Store): void {
  const statusEl = byId("app-status");
  const setStatus: SetStatus = (text, kind = "info") => {
    statusEl.textContent = text;
    statusEl.className = `status ${kind}`;
  };

  mountToolRail(editor);
  mountProperties(editor, store);
  mountSheetSettings(editor, store);
  mountTopBar(editor, store, setStatus);
  mountStatusBar(editor, store);
  mountHelp();

  store.onAutosave = (ok) =>
    ok ? setStatus("All changes saved in this browser", "ok") : setStatus("Autosave failed: browser storage full or disabled", "error");

  if (!API_ENABLED) setStatus("Preview mode: work autosaves in this browser", "info");

  editor.setTool("select");
  void openFromUrl(editor, store, setStatus);
}

/** editor.html?map=<id> opens a map saved in the user's account. */
async function openFromUrl(editor: Editor, store: Store, setStatus: SetStatus): Promise<void> {
  const id = new URLSearchParams(location.search).get("map");
  if (!id) return;
  history.replaceState(null, "", location.pathname); // tidy the address bar
  if (!API_ENABLED) return;

  await session.ready;
  if (!session.user && !(await openAuthDialog("login"))) {
    setStatus("Log in to open maps saved in your account", "info");
    return;
  }
  try {
    setStatus("Opening map…");
    const saved = await api.getMap(id);
    store.replaceDoc(parseDoc(saved.doc));
    cloud.id = saved.id;
    editor.fitToSheet();
    setStatus(`Opened "${saved.title}" from your account`, "ok");
  } catch (err) {
    setStatus(`Couldn't open that map: ${(err as Error).message}`, "error");
  }
}

// ---------------------------------------------------------------------------
// Tool rail + tool options
// ---------------------------------------------------------------------------

function mountToolRail(editor: Editor): void {
  const rail = byId("toolrail");
  const opts = byId("tool-options");
  const buttons = new Map<ToolId, HTMLButtonElement>();

  for (const t of TOOL_META) {
    const b = el("button", "tool-btn");
    b.type = "button";
    b.title = `${t.label} (${t.key}): ${t.hint}`;
    b.setAttribute("aria-label", `${t.label} (shortcut ${t.key})`);
    b.innerHTML = ICONS[t.id]; // constant, trusted SVG
    b.append(el("span", "tool-label", t.label), el("span", "tool-key", t.key));
    b.addEventListener("click", () => editor.setTool(t.id));
    rail.append(b);
    buttons.set(t.id, b);
  }

  editor.onToolChange = (id) => {
    for (const [k, b] of buttons) {
      b.classList.toggle("active", k === id);
      b.setAttribute("aria-pressed", String(k === id));
    }
    const meta = TOOL_META.find((m) => m.id === id)!;
    renderToolOptions(editor, opts, id, meta.label, meta.hint);
  };
}

/** One row of a "pick a type" list (road type, wood type...). */
interface PickItem {
  value: string;
  label: string;
  /** Small grey text on the right, e.g. the width. */
  detail?: string;
  /** CSS classes of the little colour sample (see theme.css). */
  swatch: string;
}

/** A radio list with a colour swatch per row, like the road-type picker. */
function pickerList(name: string, items: PickItem[], current: string, onPick: (value: string) => void): HTMLElement {
  const list = el("div", "road-list");
  for (const it of items) {
    const item = el("label", "road-option");
    const radio = el("input");
    radio.type = "radio";
    radio.name = name;
    radio.value = it.value;
    radio.checked = it.value === current;
    radio.addEventListener("change", () => onPick(it.value));
    item.append(radio, el("span", it.swatch), el("span", "", it.label), el("span", "muted small", it.detail ?? ""));
    list.append(item);
  }
  return list;
}

function renderToolOptions(editor: Editor, root: HTMLElement, id: ToolId, label: string, hint: string): void {
  root.replaceChildren(el("h2", "panel-title", `Tool · ${label}`));
  editor.onMeasurementsChange = () => {}; // only the Measure panel listens

  if (id === "road") {
    root.append(
      pickerList(
        "road-class",
        ROAD_CLASSES.map((cls) => ({
          value: cls,
          label: ROAD_INFO[cls].label,
          detail: `${ROAD_INFO[cls].width} m`,
          swatch: `road-swatch road-${cls}`,
        })),
        editor.options.roadClass,
        (v) => (editor.options.roadClass = v as RoadClass),
      ),
    );
  }

  if (id === "river") {
    root.append(
      pickerList(
        "river-class",
        RIVER_CLASSES.map((cls) => ({
          value: cls,
          label: RIVER_INFO[cls].label,
          detail: `${RIVER_INFO[cls].width} m`,
          swatch: `pick-swatch river-${cls}`,
        })),
        editor.options.riverClass,
        (v) => (editor.options.riverClass = v as RiverClass),
      ),
    );
  }

  if (id === "treeline") {
    root.append(
      pickerList(
        "tree-class",
        TREELINE_CLASSES.map((cls) => ({
          value: cls,
          label: TREELINE_INFO[cls].label,
          detail: `${TREELINE_INFO[cls].width} m`,
          swatch: `pick-swatch tree-${cls}`,
        })),
        editor.options.treeClass,
        (v) => (editor.options.treeClass = v as TreelineClass),
      ),
    );
  }

  if (id === "woodland") {
    root.append(
      pickerList(
        "forest-type",
        FOREST_TYPES.map((t) => ({ value: t, label: FOREST_INFO[t].label, swatch: `pick-swatch forest-${t}` })),
        editor.options.forestType,
        (v) => (editor.options.forestType = v as ForestType),
      ),
    );
  }

  if (id === "contour") {
    const input = numberInput(editor.options.contourElevation, -1000, 9000, 10);
    input.addEventListener("change", () => {
      const v = Number(input.value);
      if (Number.isFinite(v)) editor.options.contourElevation = v;
    });
    root.append(field("Height of next contour (m)", input), el("p", "muted small", "Every 50 m is drawn as a bold index contour."));
  }

  if (id === "label") {
    const input = numberInput(editor.options.labelSize, 1, 1000, 5);
    input.addEventListener("change", () => {
      const v = Number(input.value);
      if (Number.isFinite(v)) editor.options.labelSize = clamp(v, 1, 1000);
    });
    root.append(field("Text height (m)", input));
  }

  if (id === "measure") {
    // Finished measurements stay pinned on the map until cleared here (or with Esc).
    const clear = button("", "btn btn-ghost", () => editor.clearMeasurements());
    const sync = () => {
      const n = editor.measurementCount;
      clear.textContent = `Clear measurements (${n})`;
      clear.disabled = n === 0;
    };
    editor.onMeasurementsChange = sync;
    sync();
    root.append(clear);
  }

  root.append(el("p", "muted small", hint));
}

function numberInput(value: number, min: number, max: number, step: number): HTMLInputElement {
  const input = el("input");
  input.type = "number";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  return input;
}

// ---------------------------------------------------------------------------
// Properties of the selected feature
// ---------------------------------------------------------------------------

/** "Road" / "Roads" etc. for the multi-selection summary. */
const KIND_PLURAL: Record<FeatureKind, [string, string]> = {
  road: ["Road", "Roads"],
  river: ["River", "Rivers"],
  treeline: ["Tree line", "Tree lines"],
  contour: ["Contour", "Contours"],
  building: ["Building", "Buildings"],
  woodland: ["Woodland", "Woodlands"],
  water: ["Lake", "Lakes"],
  label: ["Text label", "Text labels"],
};

/** e.g. "3 Roads, 2 Buildings". */
function describeKinds(fs: readonly Feature[]): string {
  const counts = new Map<FeatureKind, number>();
  for (const f of fs) counts.set(f.kind, (counts.get(f.kind) ?? 0) + 1);
  return FEATURE_KINDS.filter((k) => counts.has(k))
    .map((k) => {
      const n = counts.get(k) ?? 0;
      return `${n} ${KIND_PLURAL[k][n === 1 ? 0 : 1]}`;
    })
    .join(", ");
}

function mountProperties(editor: Editor, store: Store): void {
  const root = byId("properties");
  let builtFor: string | undefined; // which selection the panel currently shows (ids joined)
  let stats: HTMLElement | null = null;
  const bound: { control: HTMLInputElement | HTMLSelectElement; read: (f: Feature) => string }[] = [];

  /**
   * Live-edit a control: changes show on the map as you type, and the whole
   * edit becomes ONE undo step when you leave the field.
   * (These controls only exist when exactly one feature is selected.)
   */
  function bind(control: HTMLInputElement | HTMLSelectElement, read: (f: Feature) => string, apply: (f: Feature, v: string) => void) {
    let before: string | null = null;
    control.addEventListener("focus", () => (before = store.snapshot()));
    control.addEventListener("input", () => {
      const f = store.selected;
      if (!f) return;
      apply(f, control.value);
      store.changed();
    });
    control.addEventListener("change", () => {
      if (before !== null && before !== store.snapshot()) store.pushUndo(before);
      before = store.snapshot();
    });
    bound.push({ control, read });
  }

  /** A <select> built from a constant list of types. */
  function typeSelect<T extends string>(values: readonly T[], labelOf: (v: T) => string): HTMLSelectElement {
    const sel = el("select");
    for (const v of values) {
      const o = el("option", "", labelOf(v));
      o.value = v;
      sel.append(o);
    }
    return sel;
  }

  /** Duplicate + Delete, shown for one or many selected features. */
  function addActions(): void {
    const row = el("div", "prop-actions");
    row.append(
      button("Duplicate", "btn btn-ghost", () => editor.duplicateSelection()),
      button("Delete", "btn btn-danger", () => store.deleteSelected()),
    );
    root.append(row);
  }

  function build(fs: Feature[]): void {
    builtFor = fs.map((f) => f.id).join(",");
    bound.length = 0;
    stats = null;
    root.replaceChildren(el("h2", "panel-title", "Selection"));

    if (fs.length === 0) {
      root.append(el("p", "muted small", "Nothing selected. Use Select (1) and click something on the map, or drag a box around several things."));
      return;
    }

    if (fs.length > 1) {
      root.append(el("div", "prop-kind", `${fs.length} features selected`), el("p", "muted small", describeKinds(fs)));
      if (fs.some((f) => KIND_INFO[f.kind].geometry === "line")) {
        stats = el("dl", "stats");
        root.append(stats);
      }
      addActions();
      return;
    }

    const f = fs[0]!;
    root.append(el("div", "prop-kind", KIND_INFO[f.kind].label));

    const name = el("input");
    name.type = "text";
    name.maxLength = LIMITS.maxName;
    name.placeholder = f.kind === "label" ? "Label text" : "Optional name";
    name.id = "prop-name";
    bind(name, (x) => x.name, (x, v) => (x.name = v.slice(0, LIMITS.maxName)));
    root.append(field(f.kind === "label" ? "Text" : "Name", name));

    if (f.kind === "road") {
      const sel = typeSelect(ROAD_CLASSES, (cls) => ROAD_INFO[cls].label);
      bind(sel, (x) => x.roadClass ?? "minor", (x, v) => (x.roadClass = v as RoadClass));
      root.append(field("Road type", sel));
    }
    if (f.kind === "river") {
      const sel = typeSelect(RIVER_CLASSES, (cls) => RIVER_INFO[cls].label);
      bind(sel, (x) => x.riverClass ?? "river", (x, v) => (x.riverClass = v as RiverClass));
      root.append(field("River size", sel));
    }
    if (f.kind === "treeline") {
      const sel = typeSelect(TREELINE_CLASSES, (cls) => TREELINE_INFO[cls].label);
      bind(sel, (x) => x.treeClass ?? "treeline", (x, v) => (x.treeClass = v as TreelineClass));
      root.append(field("Type", sel));
    }
    if (f.kind === "woodland") {
      const sel = typeSelect(FOREST_TYPES, (t) => FOREST_INFO[t].label);
      bind(sel, (x) => x.forestType ?? "deciduous", (x, v) => (x.forestType = v as ForestType));
      root.append(field("Wood type", sel));
    }
    if (f.kind === "contour") {
      const n = numberInput(0, -1000, 9000, 10);
      bind(n, (x) => String(x.elevation ?? 0), (x, v) => {
        const num = Number(v);
        if (Number.isFinite(num)) x.elevation = num;
      });
      root.append(field("Height (m)", n));
    }
    if (f.kind === "label") {
      const n = numberInput(30, 1, 1000, 5);
      bind(n, (x) => String(x.size ?? 30), (x, v) => {
        const num = Number(v);
        if (Number.isFinite(num) && num > 0) x.size = clamp(num, 1, 1000);
      });
      root.append(field("Text height (m)", n));
    }

    stats = el("dl", "stats");
    root.append(stats);
    addActions();
  }

  function update(fs: readonly Feature[]): void {
    const f = fs.length === 1 ? fs[0] : undefined;
    if (f) {
      for (const b of bound) {
        if (document.activeElement !== b.control) b.control.value = b.read(f);
      }
    }
    if (!stats) return;
    const rows: [string, string][] = [];
    if (!f) {
      // several selected: combined length of the line features (roads, rivers...)
      const lines = fs.filter((x) => KIND_INFO[x.kind].geometry === "line");
      rows.push(["Combined length", formatDistance(lines.reduce((sum, x) => sum + polylineLength(x.points), 0))]);
    } else {
      const geom = KIND_INFO[f.kind].geometry;
      if (geom === "line") {
        rows.push(["Length", formatDistance(polylineLength(f.points))]);
        rows.push(["Points", String(f.points.length)]);
      } else if (geom === "area") {
        rows.push(["Area", formatArea(polygonArea(f.points))]);
        rows.push(["Perimeter", formatDistance(polylineLength(f.points, true))]);
        rows.push(["Corners", String(f.points.length)]);
      } else if (f.points[0]) {
        rows.push(["Grid ref", gridRef(store.doc, f.points[0])]);
      }
    }
    stats.replaceChildren(...rows.flatMap(([k, v]) => [el("dt", "", k), el("dd", "", v)]));
  }

  store.subscribe(() => {
    const fs = store.selectedFeatures;
    if (fs.map((f) => f.id).join(",") !== builtFor) build(fs);
    update(fs);
  });
  build(store.selectedFeatures);

  // A new text label: jump straight to typing its text. (The editor has already
  // switched back to Select and selected the new feature, whatever its kind.)
  editor.onFeatureCreated = (f) => {
    if (f.kind !== "label") return;
    const input = document.getElementById("prop-name") as HTMLInputElement | null;
    input?.focus();
    input?.select();
  };
}

// ---------------------------------------------------------------------------
// Sheet size, grid, view & snapping
// ---------------------------------------------------------------------------

function mountSheetSettings(editor: Editor, store: Store): void {
  const width = byId<HTMLInputElement>("doc-width");
  const height = byId<HTMLInputElement>("doc-height");
  const grid = byId<HTMLSelectElement>("doc-grid");
  const toggles: [HTMLInputElement, keyof Store["view"]][] = [
    [byId("view-grid"), "showGrid"],
    [byId("view-contours"), "showContours"],
    [byId("view-labels"), "showLabels"],
    [byId("snap-points"), "snapPoints"],
    [byId("snap-grid"), "snapGrid"],
  ];

  const sizeChange = (input: HTMLInputElement, key: "width" | "height") => {
    input.addEventListener("change", () => {
      const v = Number(input.value);
      if (!Number.isFinite(v)) return;
      store.checkpoint();
      store.doc[key] = clamp(Math.round(v), LIMITS.minSheet, LIMITS.maxSheet);
      store.changed();
      editor.fitToSheet();
    });
  };
  sizeChange(width, "width");
  sizeChange(height, "height");

  grid.addEventListener("change", () => {
    store.checkpoint();
    store.doc.gridSpacing = Number(grid.value) || 100;
    store.changed();
  });

  for (const [input, key] of toggles) {
    input.addEventListener("change", () => store.setView({ [key]: input.checked }));
  }

  const sync = () => {
    if (document.activeElement !== width) width.value = String(store.doc.width);
    if (document.activeElement !== height) height.value = String(store.doc.height);
    const g = String(store.doc.gridSpacing);
    if (![...grid.options].some((o) => o.value === g)) grid.append(Object.assign(el("option", "", `${g} m`), { value: g }));
    grid.value = g;
    for (const [input, key] of toggles) input.checked = store.view[key];
  };
  store.subscribe(sync);
  sync();
}

// ---------------------------------------------------------------------------
// Top bar: title, undo/redo, file actions
// ---------------------------------------------------------------------------

function mountTopBar(editor: Editor, store: Store, setStatus: (t: string, k?: StatusKind) => void): void {
  const title = byId<HTMLInputElement>("doc-title");
  const undo = byId<HTMLButtonElement>("btn-undo");
  const redo = byId<HTMLButtonElement>("btn-redo");
  const fileInput = byId<HTMLInputElement>("file-input");

  title.maxLength = LIMITS.maxTitle;
  let before: string | null = null;
  title.addEventListener("focus", () => (before = store.snapshot()));
  title.addEventListener("input", () => {
    store.doc.title = title.value.slice(0, LIMITS.maxTitle);
    store.changed();
  });
  title.addEventListener("change", () => {
    if (!title.value.trim()) {
      title.value = "Untitled";
      store.doc.title = title.value;
      store.changed();
    }
    if (before !== null && before !== store.snapshot()) store.pushUndo(before);
    before = store.snapshot();
  });

  undo.addEventListener("click", () => store.undo());
  redo.addEventListener("click", () => store.redo());

  byId("btn-new").addEventListener("click", () => {
    if (!confirm("Start a new blank map?\n\nThe current map is replaced (you can still Undo, or Export it first to keep a copy).")) return;
    store.newDoc();
    cloud.id = null;
    editor.fitToSheet();
    setStatus("New map started", "ok");
  });

  byId("btn-open").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    try {
      store.replaceDoc(await importJson(file));
      cloud.id = null;
      editor.fitToSheet();
      setStatus(`Opened "${store.doc.title}"`, "ok");
    } catch (err) {
      setStatus(`Couldn't open file: ${(err as Error).message}`, "error");
    }
  });

  byId("btn-export-json").addEventListener("click", () => {
    exportJson(store.doc);
    setStatus("Map file downloaded", "ok");
  });

  byId("btn-export-png").addEventListener("click", async () => {
    setStatus("Rendering image…");
    try {
      await exportPng(store.doc, store.view);
      setStatus("Image downloaded", "ok");
    } catch (err) {
      setStatus(`Export failed: ${(err as Error).message}`, "error");
    }
  });

  /** Save to the user's account: update the existing copy, or create one. */
  const save = byId<HTMLButtonElement>("btn-save");
  save.addEventListener("click", async () => {
    if (!API_ENABLED) {
      setStatus("Preview mode: your map autosaves in this browser. Use Export to keep a file.", "info");
      return;
    }
    await session.ready;
    if (!session.user && !(await openAuthDialog("login"))) return;

    save.disabled = true;
    setStatus("Saving…");
    try {
      let saved: MapSummary | null = null;
      const id = cloud.id;
      if (id) {
        try {
          saved = await api.updateMap(id, store.doc);
        } catch (err) {
          // Deleted elsewhere, or belongs to a different account: save as new.
          if (!(err instanceof ApiError && err.status === 404)) throw err;
        }
      }
      saved ??= await api.createMap(store.doc);
      cloud.id = saved.id;
      setStatus(`Saved "${saved.title}" to your account`, "ok");
    } catch (err) {
      setStatus(`Save failed: ${(err as Error).message}`, "error");
    } finally {
      save.disabled = false;
    }
  });

  const sync = () => {
    if (document.activeElement !== title) title.value = store.doc.title;
    undo.disabled = !store.canUndo;
    redo.disabled = !store.canRedo;
  };
  store.subscribe(sync);
  sync();
}

// ---------------------------------------------------------------------------
// Status bar: cursor position, grid reference, scale
// ---------------------------------------------------------------------------

function mountStatusBar(editor: Editor, store: Store): void {
  const pos = byId("status-pos");
  const scale = byId("status-scale");

  editor.onCursor = (w) => {
    if (!w) {
      pos.textContent = "";
      return;
    }
    const e = Math.round(w.x);
    const n = Math.round(store.doc.height - w.y);
    pos.textContent = `Grid ${gridRef(store.doc, w)}  ·  E ${e} m  N ${n} m`;
  };

  editor.onZoom = () => {
    // On a typical screen 1 px ≈ 0.2646 mm, so this is the scale a printout at 100% would have.
    const denom = 1 / (editor.cam.scale * 0.0002646);
    const mag = 10 ** (Math.floor(Math.log10(denom)) - 1);
    scale.textContent = `≈ 1:${(Math.round(denom / mag) * mag).toLocaleString("en-GB")}`;
  };

  editor.onZoom();

  byId("btn-zoom-in").addEventListener("click", () => editor.zoomBy(1.25));
  byId("btn-zoom-out").addEventListener("click", () => editor.zoomBy(0.8));
  byId("btn-zoom-fit").addEventListener("click", () => editor.fitToSheet());
}

// ---------------------------------------------------------------------------
// Help popover: keyboard & mouse controls (opened by the "?" button or key)
// ---------------------------------------------------------------------------

/** Each row: alternatives (separated by "/"), each a combo of keys joined by "+". Plain text entries have no kbd. */
interface HelpRow {
  keys: string[][];
  text: string;
}

const HELP_GROUPS: { title: string; rows: HelpRow[] }[] = [
  {
    title: "Tools",
    rows: [
      { keys: [["1"]], text: "Select" },
      { keys: [["2"], ["3"], ["4"]], text: "Road · River · Tree line" },
      { keys: [["5"], ["6"], ["7"]], text: "Contour · Woodland · Lake" },
      { keys: [["8"], ["9"], ["0"]], text: "Building · Text · Measure" },
    ],
  },
  {
    title: "Drawing",
    rows: [
      { keys: [["Click"]], text: "Add a point" },
      { keys: [["Double-click"], ["Enter"], ["Right-click"]], text: "Finish" },
      { keys: [["Shift"]], text: "Lock angle (15° steps); square building" },
      { keys: [["Backspace"]], text: "Remove last point" },
      { keys: [["Esc"]], text: "Cancel, back to Select" },
    ],
  },
  {
    title: "Selection",
    rows: [
      { keys: [["Drag"]], text: "Box-select on empty space" },
      { keys: [["Shift", "Click"]], text: "Add / remove from selection" },
      { keys: [["←"], ["→"], ["↑"], ["↓"]], text: "Nudge 1 m" },
      { keys: [["Shift", "Arrows"]], text: "Nudge 10 m" },
      { keys: [["Delete"]], text: "Delete selection" },
    ],
  },
  {
    title: "Edit",
    rows: [
      { keys: [["Ctrl", "Z"], ["Ctrl", "Y"]], text: "Undo / Redo" },
      { keys: [["Ctrl", "C"], ["Ctrl", "X"], ["Ctrl", "V"]], text: "Copy / Cut / Paste" },
      { keys: [["Ctrl", "D"]], text: "Duplicate" },
      { keys: [["Ctrl", "A"]], text: "Select all" },
    ],
  },
  {
    title: "View",
    rows: [
      { keys: [["Wheel"]], text: "Zoom at cursor" },
      { keys: [["+"], ["-"]], text: "Zoom in / out" },
      { keys: [["Home"]], text: "Fit map to window" },
      { keys: [["Right-drag"], ["Middle-drag"], ["Space", "Drag"]], text: "Pan" },
    ],
  },
];

function mountHelp(): void {
  const btn = byId<HTMLButtonElement>("btn-help");
  const stage = btn.closest(".stage") ?? document.body;
  const pop = el("div", "help-popover");
  pop.id = "help-popover";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Controls and shortcuts");
  pop.hidden = true;

  pop.append(el("h2", "help-title", "Controls & shortcuts"));
  for (const g of HELP_GROUPS) {
    const dl = el("dl", "help-list");
    for (const row of g.rows) {
      const dt = el("dt");
      row.keys.forEach((combo, i) => {
        if (i > 0) dt.append(el("span", "help-sep", "/"));
        combo.forEach((k, j) => {
          if (j > 0) dt.append(el("span", "help-sep", "+"));
          dt.append(el("kbd", "", k));
        });
      });
      dl.append(dt, el("dd", "", row.text));
    }
    pop.append(el("h3", "help-group", g.title), dl);
  }
  stage.append(pop);

  const isOpen = () => !pop.hidden;
  const setOpen = (open: boolean, returnFocus = false) => {
    pop.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (open) pop.focus();
    else if (returnFocus) btn.focus();
  };
  pop.tabIndex = -1;

  btn.addEventListener("click", () => setOpen(!isOpen(), true));

  window.addEventListener(
    "keydown",
    (ev) => {
      if (ev.key === "Escape" && isOpen()) {
        ev.preventDefault();
        ev.stopImmediatePropagation(); // don't also drop back to Select
        setOpen(false, true);
        return;
      }
      if (ev.key !== "?" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      ev.preventDefault();
      const open = !isOpen();
      setOpen(open, !open);
    },
    true,
  );

  document.addEventListener("pointerdown", (ev) => {
    if (!isOpen()) return;
    const t = ev.target as Node | null;
    if (t && (pop.contains(t) || btn.contains(t))) return;
    setOpen(false);
  });
}

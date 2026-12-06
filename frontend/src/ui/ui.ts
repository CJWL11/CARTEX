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
import { KIND_INFO, LIMITS, ROAD_CLASSES, ROAD_INFO, type Feature, type RoadClass } from "../editor/types";
import { clamp, formatArea, formatDistance, gridRef, polygonArea, polylineLength } from "../editor/geometry";
import { exportJson, exportPng, importJson } from "../editor/io";
import { parseDoc } from "../editor/validate";
import { byId, el, field } from "../shared/dom";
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
  const hint = byId("status-hint");
  const opts = byId("tool-options");
  const buttons = new Map<ToolId, HTMLButtonElement>();

  for (const t of TOOL_META) {
    const b = el("button", "tool-btn");
    b.type = "button";
    b.title = `${t.label} (${t.key.toUpperCase()})`;
    b.innerHTML = ICONS[t.id]; // constant, trusted SVG
    b.append(el("span", "tool-label", t.label), el("span", "tool-key", t.key.toUpperCase()));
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
    hint.textContent = meta.hint;
    renderToolOptions(editor, opts, id, meta.label, meta.hint);
  };
}

function renderToolOptions(editor: Editor, root: HTMLElement, id: ToolId, label: string, hint: string): void {
  root.replaceChildren(el("h2", "panel-title", `Tool · ${label}`));

  if (id === "road") {
    const list = el("div", "road-list");
    for (const cls of ROAD_CLASSES) {
      const info = ROAD_INFO[cls];
      const item = el("label", "road-option");
      const radio = el("input");
      radio.type = "radio";
      radio.name = "road-class";
      radio.value = cls;
      radio.checked = editor.options.roadClass === cls;
      radio.addEventListener("change", () => (editor.options.roadClass = cls));
      const swatch = el("span", `road-swatch road-${cls}`);
      item.append(radio, swatch, el("span", "", info.label), el("span", "muted small", `${info.width} m`));
      list.append(item);
    }
    root.append(list);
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

function mountProperties(editor: Editor, store: Store): void {
  const root = byId("properties");
  let builtFor: string | null | undefined; // which feature the panel currently shows
  let stats: HTMLElement | null = null;
  const bound: { control: HTMLInputElement | HTMLSelectElement; read: (f: Feature) => string }[] = [];

  /**
   * Live-edit a control: changes show on the map as you type, and the whole
   * edit becomes ONE undo step when you leave the field.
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

  function build(f: Feature | undefined): void {
    builtFor = f?.id ?? null;
    bound.length = 0;
    stats = null;
    root.replaceChildren(el("h2", "panel-title", "Selection"));
    if (!f) {
      root.append(el("p", "muted small", "Nothing selected. Use Select (V) and click something on the map."));
      return;
    }
    root.append(el("div", "prop-kind", KIND_INFO[f.kind].label));

    const name = el("input");
    name.type = "text";
    name.maxLength = LIMITS.maxName;
    name.placeholder = f.kind === "label" ? "Label text" : "Optional name";
    name.id = "prop-name";
    bind(name, (x) => x.name, (x, v) => (x.name = v.slice(0, LIMITS.maxName)));
    root.append(field(f.kind === "label" ? "Text" : "Name", name));

    if (f.kind === "road") {
      const sel = el("select");
      for (const cls of ROAD_CLASSES) {
        const o = el("option", "", ROAD_INFO[cls].label);
        o.value = cls;
        sel.append(o);
      }
      bind(sel, (x) => x.roadClass ?? "minor", (x, v) => (x.roadClass = v as RoadClass));
      root.append(field("Road type", sel));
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

    const del = el("button", "btn btn-danger", "Delete");
    del.type = "button";
    del.addEventListener("click", () => store.deleteSelected());
    root.append(del);
  }

  function update(f: Feature): void {
    for (const b of bound) {
      if (document.activeElement !== b.control) b.control.value = b.read(f);
    }
    if (!stats) return;
    const rows: [string, string][] = [];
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
    stats.replaceChildren(...rows.flatMap(([k, v]) => [el("dt", "", k), el("dd", "", v)]));
  }

  store.subscribe(() => {
    const f = store.selected;
    if ((f?.id ?? null) !== builtFor) build(f);
    if (f) update(f);
  });
  build(store.selected);

  // A new text label: jump straight to typing its text.
  editor.onFeatureCreated = (f) => {
    if (f.kind !== "label") return;
    editor.setTool("select");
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
      title.value = "Untitled map";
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

/**
 * main.ts: the website's starting point.
 *
 * 1. Sets up client-side contour generation (maplibre-contour).
 * 2. Creates the map with the CARTEX topographic style.
 * 3. Wires up the sidebar toggles and top-bar buttons.
 * 4. Pings the backend so we can see the API is reachable.
 */
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import mlcontour from "maplibre-contour";
import "./styles/theme.css";
import { buildTopoStyle } from "./map/topoStyle";
import { DEM_TILES_URL } from "./map/sources";
import { api, API_ENABLED } from "./api/client";

// ---------------------------------------------------------------
// 1. Contours
// maplibre-contour downloads elevation tiles and computes contour
// lines in a background worker, in the browser. No contour data has
// to be stored or served by us.
//
// `thresholds` = { zoom: [minor interval, index interval] } in metres.
// Zoomed out -> sparse contours; zoomed in -> every 10 m.
// ---------------------------------------------------------------
const demSource = new mlcontour.DemSource({
  url: DEM_TILES_URL,
  encoding: "terrarium",
  maxzoom: 13,
  worker: true,
});
demSource.setupMaplibre(maplibregl);

const contourTilesUrl = demSource.contourProtocolUrl({
  multiplier: 1, // metres (use 3.28084 for feet)
  thresholds: {
    9: [200, 1000],
    11: [100, 500],
    12: [50, 250],
    13: [20, 100],
    14: [10, 50],
  },
  elevationKey: "ele",
  levelKey: "level",
  contourLayer: "contours",
});

// ---------------------------------------------------------------
// 2. Map
// Starting view: the Lake District (good relief for testing contours).
// ---------------------------------------------------------------
const map = new maplibregl.Map({
  container: "map",
  style: buildTopoStyle(contourTilesUrl, demSource.sharedDemProtocolUrl),
  center: [-3.1, 54.45],
  zoom: 11,
  maxZoom: 18,
  attributionControl: { compact: true },
});

map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

// If a tile or style fails to load, log it rather than crash the page.
map.on("error", (e) => console.warn("[map]", e.error?.message ?? e));

// ---------------------------------------------------------------
// 3. Sidebar layer toggles
// Each checkbox has data-layer-group="contours|hillshade|labels".
// We show/hide every style layer whose metadata.group matches.
// ---------------------------------------------------------------
function setGroupVisibility(group: string, visible: boolean): void {
  for (const layer of map.getStyle().layers) {
    const meta = layer.metadata as { group?: string } | undefined;
    if (meta?.group === group) {
      map.setLayoutProperty(layer.id, "visibility", visible ? "visible" : "none");
    }
  }
}

map.on("load", () => {
  document.querySelectorAll<HTMLInputElement>("input[data-layer-group]").forEach((input) => {
    input.addEventListener("change", () => {
      setGroupVisibility(input.dataset.layerGroup!, input.checked);
    });
  });
});

// Top-bar buttons: placeholder behaviour until the editor is built.
document.getElementById("btn-save")?.addEventListener("click", async () => {
  if (!API_ENABLED) {
    setStatus("Preview mode: saving needs the server", "error");
    return;
  }
  const center = map.getCenter();
  try {
    const saved = await api.createMap({
      title: `Untitled map ${new Date().toLocaleString()}`,
      view: { center: [center.lng, center.lat], zoom: map.getZoom() },
    });
    setStatus(`Saved "${saved.title}"`, "ok");
  } catch (err) {
    setStatus(`Save failed: ${(err as Error).message}`, "error");
  }
});

// ---------------------------------------------------------------
// 4. Backend health check
// ---------------------------------------------------------------
function setStatus(text: string, kind: "ok" | "error"): void {
  const el = document.getElementById("api-status");
  if (!el) return;
  el.textContent = text; // textContent (never innerHTML) prevents XSS
  el.className = `status ${kind}`;
}

if (API_ENABLED) {
  api
    .health()
    .then(() => setStatus("Server connected", "ok"))
    .catch(() => setStatus("Server unreachable", "error"));
} else {
  setStatus("Preview mode (no server)", "ok");
}

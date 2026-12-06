/**
 * topoStyle.ts: the "recipe" that turns raw map data into a
 * topographic-looking map.
 *
 * A MapLibre style is a list of LAYERS drawn bottom-to-top, like
 * sheets of tracing paper:
 *
 *   paper background
 *   -> land cover (woods, grass)
 *   -> hillshade (soft relief shading)
 *   -> water
 *   -> contour lines (brown)
 *   -> buildings
 *   -> roads, paths, railways
 *   -> boundaries
 *   -> labels (place names, peaks, contour heights)
 *
 * Each layer's `metadata.group` is used by the sidebar toggles in main.ts
 * to switch groups (contours / hillshade / labels) on and off.
 */
import type { StyleSpecification, LayerSpecification } from "maplibre-gl";
import { palette as c } from "./palette";
import { ATTRIBUTION, GLYPHS_URL, VECTOR_TILES_URL } from "./sources";

const FONT = ["Noto Sans Regular"];
const FONT_ITALIC = ["Noto Sans Italic"];
const FONT_BOLD = ["Noto Sans Bold"];

/**
 * @param contourTilesUrl tile URL produced by maplibre-contour (see main.ts)
 * @param demTilesUrl     raster-dem URL for hillshading (also from main.ts)
 */
export function buildTopoStyle(contourTilesUrl: string, demTilesUrl: string): StyleSpecification {
  const layers: LayerSpecification[] = [
    // ---------------- Base ----------------
    { id: "paper", type: "background", paint: { "background-color": c.paper } },

    // ---------------- Land cover ----------------
    {
      id: "landuse-urban",
      type: "fill",
      source: "omt",
      "source-layer": "landuse",
      filter: ["in", ["get", "class"], ["literal", ["residential", "commercial", "industrial", "retail"]]],
      paint: { "fill-color": c.urban },
    },
    {
      id: "landcover-grass",
      type: "fill",
      source: "omt",
      "source-layer": "landcover",
      filter: ["in", ["get", "class"], ["literal", ["grass", "farmland"]]],
      paint: { "fill-color": c.grass, "fill-opacity": 0.6 },
    },
    {
      id: "landcover-scrub",
      type: "fill",
      source: "omt",
      "source-layer": "landcover",
      filter: ["in", ["get", "class"], ["literal", ["scrub", "wetland"]]],
      paint: { "fill-color": c.scrub, "fill-opacity": 0.8 },
    },
    {
      id: "landcover-wood",
      type: "fill",
      source: "omt",
      "source-layer": "landcover",
      filter: ["==", ["get", "class"], "wood"],
      paint: { "fill-color": c.wood },
    },
    {
      id: "park",
      type: "fill",
      source: "omt",
      "source-layer": "park",
      paint: { "fill-color": c.park, "fill-opacity": 0.5 },
    },

    // ---------------- Relief shading ----------------
    {
      id: "hillshade",
      type: "hillshade",
      source: "dem",
      metadata: { group: "hillshade" },
      paint: {
        "hillshade-exaggeration": 0.35,
        "hillshade-shadow-color": "#6b4a2b",
        "hillshade-highlight-color": "#fffaf0",
        "hillshade-accent-color": "#8b5a2b",
      },
    },

    // ---------------- Water ----------------
    {
      id: "water",
      type: "fill",
      source: "omt",
      "source-layer": "water",
      paint: { "fill-color": c.water },
    },
    {
      id: "waterway",
      type: "line",
      source: "omt",
      "source-layer": "waterway",
      paint: {
        "line-color": c.waterLine,
        "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.5, 16, 2.5],
      },
    },

    // ---------------- Contours ----------------
    // `level` = 1 marks an index (major) contour, 0 a regular one.
    {
      id: "contour-minor",
      type: "line",
      source: "contours",
      "source-layer": "contours",
      metadata: { group: "contours" },
      filter: ["==", ["get", "level"], 0],
      paint: { "line-color": c.contour, "line-width": 0.6, "line-opacity": 0.7 },
    },
    {
      id: "contour-index",
      type: "line",
      source: "contours",
      "source-layer": "contours",
      metadata: { group: "contours" },
      filter: ["==", ["get", "level"], 1],
      paint: { "line-color": c.contourIndex, "line-width": 1.2 },
    },

    // ---------------- Buildings ----------------
    {
      id: "building",
      type: "fill",
      source: "omt",
      "source-layer": "building",
      minzoom: 13,
      paint: { "fill-color": c.building, "fill-outline-color": c.buildingOutline },
    },

    // ---------------- Transport ----------------
    // Roads use a "casing" (darker, wider line) under a coloured fill line,
    // the classic printed-map look.
    {
      id: "road-casing",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": c.roadCasing,
        "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 8, 1, 18, 22],
      },
    },
    {
      id: "road-minor",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["tertiary", "minor"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": c.minor,
        "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 8, 0.5, 18, 18],
      },
    },
    {
      id: "road-secondary",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      filter: ["==", ["get", "class"], "secondary"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": c.secondary,
        "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 8, 0.6, 18, 18],
      },
    },
    {
      id: "road-primary",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["primary", "trunk"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": c.primary,
        "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 8, 0.7, 18, 20],
      },
    },
    {
      id: "road-motorway",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      filter: ["==", ["get", "class"], "motorway"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": c.motorway,
        "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 6, 0.8, 18, 22],
      },
    },
    {
      // Footpaths & tracks: dashed brown, a strong signal on a topo map.
      id: "path",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      filter: ["in", ["get", "class"], ["literal", ["path", "track"]]],
      minzoom: 12,
      paint: { "line-color": c.path, "line-width": 1, "line-dasharray": [3, 2] },
    },
    {
      id: "rail",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      filter: ["==", ["get", "class"], "rail"],
      paint: { "line-color": c.rail, "line-width": 1.2, "line-dasharray": [4, 2] },
    },

    // ---------------- Boundaries ----------------
    {
      id: "boundary",
      type: "line",
      source: "omt",
      "source-layer": "boundary",
      filter: ["<=", ["get", "admin_level"], 4],
      paint: { "line-color": c.boundary, "line-width": 1, "line-dasharray": [6, 2, 1, 2] },
    },

    // ---------------- Labels ----------------
    {
      id: "contour-label",
      type: "symbol",
      source: "contours",
      "source-layer": "contours",
      metadata: { group: "contours" },
      filter: ["==", ["get", "level"], 1],
      layout: {
        "symbol-placement": "line",
        "text-field": ["concat", ["number-format", ["get", "ele"], {}], " m"],
        "text-font": FONT,
        "text-size": 10,
      },
      paint: { "text-color": c.contourLabel, "text-halo-color": c.labelHalo, "text-halo-width": 1.5 },
    },
    {
      id: "water-name",
      type: "symbol",
      source: "omt",
      "source-layer": "water_name",
      metadata: { group: "labels" },
      layout: { "text-field": ["get", "name"], "text-font": FONT_ITALIC, "text-size": 12 },
      paint: { "text-color": c.waterLabel, "text-halo-color": c.labelHalo, "text-halo-width": 1 },
    },
    {
      id: "road-name",
      type: "symbol",
      source: "omt",
      "source-layer": "transportation_name",
      metadata: { group: "labels" },
      minzoom: 14,
      layout: {
        "symbol-placement": "line",
        "text-field": ["get", "name"],
        "text-font": FONT,
        "text-size": 11,
      },
      paint: { "text-color": c.label, "text-halo-color": c.labelHalo, "text-halo-width": 1.5 },
    },
    {
      id: "peak",
      type: "symbol",
      source: "omt",
      "source-layer": "mountain_peak",
      metadata: { group: "labels" },
      layout: {
        "text-field": ["concat", "▲ ", ["get", "name"], "\n", ["to-string", ["get", "ele"]], " m"],
        "text-font": FONT,
        "text-size": 11,
        "text-anchor": "top",
      },
      paint: { "text-color": c.peak, "text-halo-color": c.labelHalo, "text-halo-width": 1.5 },
    },
    {
      id: "place",
      type: "symbol",
      source: "omt",
      "source-layer": "place",
      metadata: { group: "labels" },
      layout: {
        "text-field": ["get", "name"],
        "text-font": FONT_BOLD,
        "text-size": ["match", ["get", "class"], "city", 16, "town", 14, "village", 12, 11],
      },
      paint: { "text-color": c.label, "text-halo-color": c.labelHalo, "text-halo-width": 2 },
    },
  ];

  return {
    version: 8,
    name: "CARTEX Topographic",
    glyphs: GLYPHS_URL,
    sources: {
      omt: { type: "vector", url: VECTOR_TILES_URL, attribution: ATTRIBUTION },
      dem: { type: "raster-dem", tiles: [demTilesUrl], encoding: "terrarium", tileSize: 256, maxzoom: 13 },
      contours: { type: "vector", tiles: [contourTilesUrl], maxzoom: 15 },
    },
    layers,
  };
}

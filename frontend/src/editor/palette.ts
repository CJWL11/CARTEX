/**
 * palette.ts: every colour used to DRAW the map.
 *
 * Classic topographic convention, tuned to the CARTEX cream/brown theme:
 * paper-cream background, brown contours, muted blue water, soft green
 * woodland, warm road colours with brown casings.
 *
 * Change a value here and the whole map restyles. (Page/UI colours live
 * separately in src/styles/theme.css.)
 */
export const palette = {
  desk: "#e6dcc6", // the "table" around the map sheet
  paper: "#fbf7ee", // the map sheet itself
  sheetBorder: "#5c3a1b",

  grid: "rgba(139, 90, 43, 0.22)",
  gridMajor: "rgba(139, 90, 43, 0.5)",
  gridLabel: "#8b5a2b",

  wood: "#d6e3bd",
  woodTree: "#7d9b58",
  woodEdge: "#9fb87e",
  treeline: "#5d7f3d",
  treelineEdge: "#3d5a28",

  water: "#b9d5e2",
  waterEdge: "#5f93ad",
  river: "#6fa3c0",
  waterLabel: "#2f6582",

  contour: "#b98656",
  contourIndex: "#8b5a2b",
  contourLabel: "#7a4c22",

  building: "#7d6a58",
  buildingEdge: "#4a3a2c",

  roadCasing: "#5c4330",
  roadMajor: "#e39a52",
  roadSecondary: "#f2d27e",
  roadMinor: "#ffffff",
  track: "#8b5a2b",
  path: "#8b5a2b",

  label: "#2e2419",
  woodLabel: "#3d5a28",
  halo: "#fbf7ee",

  select: "#d9480f",
  handle: "#ffffff",
  draft: "#8b5a2b",
  measure: "#c2410c",
} as const;

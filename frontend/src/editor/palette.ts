/**
 * palette.ts: every colour used to DRAW the map.
 *
 * Classic topographic convention, tuned to the CARTEX teal / cream / vermillion theme:
 * cream paper, brown contours, muted blue water, soft green
 * woodland, warm road colours with brown casings.
 *
 * Change a value here and the whole map restyles. (Page/UI colours live
 * separately in src/styles/theme.css.)
 */
export const palette = {
  desk: "#123533", // the dark teal "room" around the map sheet
  deskLight: "#1f4c48", // pool of light under the sheet
  deskDark: "#061615", // corners falling into shadow
  paper: "#f7f1e3", // the map sheet itself
  sheetBorder: "#143836",

  grid: "rgba(20, 56, 54, 0.16)",
  gridMajor: "rgba(20, 56, 54, 0.42)",
  gridLabel: "#1f4f4b",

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
  roadMajor: "#e4572e",
  roadSecondary: "#f2b65e",
  roadMinor: "#ffffff",
  track: "#8b5a2b",
  path: "#8b5a2b",

  label: "#1f2b2a",
  woodLabel: "#3d5a28",
  halo: "#f7f1e3",

  select: "#e34f2c",
  handle: "#ffffff",
  draft: "#1f5a55",
  measure: "#e34f2c",
} as const;

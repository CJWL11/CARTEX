/**
 * palette.ts: every colour used to DRAW the map.
 *
 * Classic topographic convention, tuned to the CARTEX green-teal / cream / vermillion theme:
 * cream paper, brown contours, muted blue water, soft green
 * woodland, warm road colours with brown casings.
 *
 * Change a value here and the whole map restyles. (Page/UI colours live
 * separately in src/styles/theme.css.)
 */
export const palette = {
  // The editor "room" (see room.ts): dark green-teal wall, a floor only slightly darker, clear skylight reflections.
  deskWallTop: "#123a30", // wall, up near the skylights
  deskWall: "#0c2c24", // wall, lower down
  deskFloorFar: "#0a271f", // floor where it meets the wall
  deskFloor: "#09231c", // floor close to you
  deskSkirting: "rgba(190, 235, 200, 0.06)", // faint line where floor meets wall
  deskLight: "rgba(190, 235, 200, 0.11)", // core of the light reflected on the wall
  deskLightSoft: "rgba(190, 235, 200, 0.055)", // its soft glow, and glints on the floor
  deskDark: "rgba(0, 0, 0, 0.4)", // corners falling into shadow
  paper: "#f7f1e3", // the map sheet itself
  sheetBorder: "#1a302c",

  grid: "rgba(24, 46, 42, 0.16)",
  gridMajor: "rgba(24, 46, 42, 0.42)",
  gridLabel: "#2a4741",

  wood: "#d6e3bd",
  woodTree: "#7d9b58",
  woodEdge: "#9fb87e",
  woodConiferous: "#c3d6b7", // slightly darker and bluer than deciduous
  woodConiferousTree: "#4a7558",
  woodConiferousEdge: "#8fae9a",
  woodMixed: "#cfe0ba",
  woodScrub: "#e6e9bd", // pale yellow-green
  woodScrubTree: "#a3a95c",
  woodScrubEdge: "#c3c98e",
  woodOrchard: "#e0eecb", // light green
  woodOrchardTree: "#6f9a4a",
  woodOrchardEdge: "#a9c68a",
  treeline: "#5d7f3d",
  treelineEdge: "#3d5a28",
  hedge: "#3f6a2c", // continuous dark-green hedge line
  hedgeDot: "#4d7a35",
  beltFill: "#cfe2b4", // wide band behind a tree belt
  beltEdge: "#9fba7f",

  water: "#b9d5e2",
  waterEdge: "#5f93ad",
  river: "#6fa3c0",
  stream: "#8dbbd3", // a little lighter than a river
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

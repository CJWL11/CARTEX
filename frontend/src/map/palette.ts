/**
 * palette.ts: colours used to DRAW the map.
 *
 * Classic topographic convention, tuned to the CARTEX cream/brown theme:
 *   - paper-cream background
 *   - brown contour lines (the traditional colour for relief)
 *   - muted blue water, soft green woodland
 *   - roads in warm orange/yellow tones, outlined in brown
 *
 * Change a value here and the whole map restyles.
 */
export const palette = {
  paper: "#f8f3e8",
  urban: "#efe6d4",
  building: "#d9c9ad",
  buildingOutline: "#bfa883",

  wood: "#d6e2bf",
  scrub: "#e3e8c8",
  grass: "#e8ecd0",
  park: "#dfe8c4",

  water: "#b7d3e0",
  waterLine: "#6f9fb8",
  waterLabel: "#3f6f8a",

  contour: "#a8774a", // minor contours
  contourIndex: "#8b5a2b", // major ("index") contours, every 5th line
  contourLabel: "#7a4c22",

  roadCasing: "#8b6a4a",
  motorway: "#e8a35a",
  primary: "#f0c070",
  secondary: "#f6dc9a",
  minor: "#fdfbf6",
  path: "#8b5a2b",
  rail: "#5c4a3a",

  boundary: "#9a7a9a",

  label: "#2e2419",
  labelHalo: "#fdfbf6",
  peak: "#5c3a1b",
} as const;

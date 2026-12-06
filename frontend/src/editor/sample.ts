/**
 * sample.ts: a small fictional example map shown on a first visit, so new
 * users immediately see what CARTEX can make. "New" gives a blank sheet.
 */
import { newId, type Feature, type MapDoc, type RoadClass, type Vec } from "./types";

/** A wobbly closed loop: hand-drawn-looking contours and lakes. */
function blob(cx: number, cy: number, rx: number, ry: number, seed: number, n = 28): Vec[] {
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wobble = 1 + 0.08 * Math.sin(a * 3 + seed) + 0.05 * Math.sin(a * 5 + seed * 2);
    pts.push({ x: Math.round(cx + Math.cos(a) * rx * wobble), y: Math.round(cy + Math.sin(a) * ry * wobble) });
  }
  return pts;
}

const line = (kind: Feature["kind"], points: [number, number][], extra: Partial<Feature> = {}): Feature => ({
  id: newId(),
  kind,
  name: "",
  points: points.map(([x, y]) => ({ x, y })),
  ...extra,
});

const road = (cls: RoadClass, points: [number, number][], name = "") => line("road", points, { roadClass: cls, name });

const building = (x: number, y: number, w: number, h: number): Feature =>
  line("building", [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);

export function createSampleDoc(): MapDoc {
  const contours: Feature[] = [];
  // A hill: nested contour rings every 10 m from 60 m to 120 m.
  for (let i = 0; i < 7; i++) {
    const points = blob(1400, 560, 460 - i * 60, 340 - i * 45, i * 0.7);
    points.push({ ...points[0]! }); // close the ring by repeating the first point
    contours.push({ id: newId(), kind: "contour", name: "", elevation: 60 + i * 10, points });
  }

  return {
    version: 1,
    title: "Kestrel Valley",
    width: 2000,
    height: 2000,
    gridSpacing: 100,
    features: [
      { id: newId(), kind: "woodland", name: "Kestrel Wood", forestType: "mixed", points: blob(480, 520, 320, 220, 1.3) },
      { id: newId(), kind: "woodland", name: "", forestType: "coniferous", points: blob(1650, 1250, 180, 140, 2.1) },
      line("woodland", [[540, 1405], [680, 1400], [690, 1455], [545, 1462]], { forestType: "orchard", name: "Old Orchard" }),
      { id: newId(), kind: "water", name: "Mere Water", points: blob(1450, 1560, 210, 120, 0.4) },
      ...contours,
      line("river", [[0, 1080], [220, 1120], [420, 1060], [640, 1180], [900, 1250], [1120, 1380], [1260, 1500]], { name: "River Brack", riverClass: "river" }),
      line("river", [[300, 1300], [360, 1230], [380, 1150], [420, 1060]], { riverClass: "stream" }),
      line("treeline", [[200, 1500], [700, 1480], [760, 1900]], { treeClass: "belt" }),
      line("treeline", [[1100, 1750], [1300, 1800], [1500, 1790]], { treeClass: "hedge" }),
      line("treeline", [[900, 820], [1000, 1150]], { treeClass: "treeline" }),
      road("major", [[0, 1720], [500, 1640], [900, 1420], [1300, 1200], [1700, 900], [2000, 760]], "A71"),
      road("minor", [[900, 1420], [760, 1340], [620, 1320], [420, 1360]]),
      road("minor", [[620, 1320], [600, 1120], [560, 820]]),
      road("track", [[1300, 1200], [1350, 940], [1400, 700], [1400, 560]]),
      road("path", [[560, 820], [800, 700], [1100, 600], [1400, 560]]),
      building(640, 1360, 40, 28),
      building(700, 1365, 30, 30),
      building(590, 1250, 26, 40),
      building(660, 1260, 50, 30),
      building(760, 1380, 36, 24),
      line("label", [[1400, 520]], { name: "High Tor", size: 40 }),
      line("label", [[660, 1215]], { name: "Brackenridge", size: 34 }),
    ],
  };
}

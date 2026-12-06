/**
 * heroMap.ts: the hand-composed map shown on the home page hero.
 *
 * "Kirkenes": a 2 km sheet with a conifer forest and a farm in a clearing, a
 * heath pond, a hill with nested contours, two roads that cross, a small
 * hamlet, hedges and a few tree belts. Everything is deterministic.
 * Coordinates are METRES, x east, y south from the sheet's top-left.
 */
import { newId, type Feature, type MapDoc, type RoadClass, type Vec } from "./types";

type P = [number, number];

const SIZE = 2000;
const clamp = (v: number): number => Math.max(0, Math.min(SIZE, v));

/** Turning angle (radians) between two vectors; 0 if either is degenerate. */
function turn(ax: number, ay: number, bx: number, by: number): number {
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  if (la < 1e-6 || lb < 1e-6) return 0;
  const c = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
  return Math.acos(c);
}

/**
 * Catmull-Rom smoothing that passes through every given point (so shared
 * junction vertices stay put). Nearly straight spans are left whole so long
 * segments remain for road names; bendy spans are subdivided.
 */
function smooth(pts: P[], closed = false): Vec[] {
  const n = pts.length;
  const at = (i: number): P => {
    const idx = closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    return pts[idx]!;
  };
  const out: Vec[] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const bend = Math.max(turn(p1[0] - p0[0], p1[1] - p0[1], dx, dy), turn(dx, dy, p3[0] - p2[0], p3[1] - p2[1]));
    const k = closed ? (bend < 0.3 ? 2 : 3) : bend < 0.25 ? 1 : bend < 0.6 ? 2 : 4;
    out.push({ x: p1[0], y: p1[1] });
    for (let j = 1; j < k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: Math.round(clamp(f(p0[0], p1[0], p2[0], p3[0]))), y: Math.round(clamp(f(p0[1], p1[1], p2[1], p3[1]))) });
    }
  }
  if (!closed) {
    const last = pts[n - 1]!;
    out.push({ x: last[0], y: last[1] });
  }
  return out;
}

/** A wobbly closed ring (first point repeated), for contours. */
function ring(cx: number, cy: number, rx: number, ry: number, seed: number, n = 40): Vec[] {
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wobble = 1 + 0.09 * Math.sin(a * 2 + seed) + 0.05 * Math.sin(a * 3 + seed * 1.7);
    pts.push({ x: Math.round(cx + Math.cos(a) * rx * wobble), y: Math.round(cy + Math.sin(a) * ry * wobble) });
  }
  pts.push({ ...pts[0]! });
  return pts;
}

const mk = (kind: Feature["kind"], points: Vec[], extra: Partial<Feature> = {}): Feature => ({
  id: newId(),
  kind,
  name: "",
  points,
  ...extra,
});
const pv = (points: P[]): Vec[] => points.map(([x, y]) => ({ x, y }));

const road = (cls: RoadClass, points: P[], name = ""): Feature => mk("road", smooth(points), { roadClass: cls, name });
const building = (x: number, y: number, w: number, h: number): Feature =>
  mk("building", pv([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]));
const label = (x: number, y: number, name: string, size: number): Feature => mk("label", pv([[x, y]]), { name, size });

export function createHeroDoc(): MapDoc {
  // Hill in the north-east: eight nested contours, 110 m to 180 m.
  const contours: Feature[] = [];
  for (let i = 0; i < 8; i++) {
    contours.push(
      mk("contour", ring(1580 + i * 6, 330 - i * 4, 340 - i * 40, 262 - i * 31, 0.6 + i * 0.1), {
        elevation: 110 + i * 10,
      }),
    );
  }

  const features: Feature[] = [
    // --- Land cover ---
    mk(
      "woodland",
      smooth(
        [
          [113, 740], [160, 610], [250, 509], [370, 420], [500, 369], [654, 320], [763, 329], [814, 423],
          [817, 498], [775, 512], [728, 540], [702, 575], [696, 612], [708, 655], [745, 677], [790, 690],
          [800, 780], [750, 865], [650, 950], [520, 1005], [385, 1000], [255, 970], [160, 860],
        ],
        true,
      ),
      { name: "Kirkenes Forest", forestType: "coniferous" },
    ),
    mk(
      "water",
      smooth(
        [
          [1307, 754], [1425, 727], [1499, 726], [1602, 737], [1685, 833], [1733, 904], [1765, 977],
          [1760, 1090], [1700, 1170], [1589, 1185], [1433, 1215], [1342, 1255], [1235, 1300], [1115, 1290],
          [1040, 1270], [1045, 1205], [1096, 1092], [1169, 946],
        ],
        true,
      ),
      { name: "Heath Pond" },
    ),
    // Orchard south-east of the farm.
    mk("woodland", smooth([[875, 725], [985, 715], [1005, 805], [890, 820]], true), { name: "Kirk Orchard", forestType: "orchard" }),
    // Deciduous copse in the south-east.
    mk(
      "woodland",
      smooth([[1520, 1610], [1600, 1555], [1700, 1575], [1745, 1650], [1690, 1725], [1590, 1735], [1525, 1690]], true),
      { name: "Hollin Copse", forestType: "deciduous" },
    ),
    ...contours,

    // --- Water ---
    mk("river", smooth([[1500, 450], [1478, 530], [1498, 610], [1468, 680], [1462, 740]]), { riverClass: "stream" }),
    mk(
      "river",
      smooth([[1250, 1295], [1262, 1400], [1290, 1500], [1360, 1600], [1385, 1720], [1450, 1830], [1470, 1920], [1480, 2000]]),
      { name: "Kirk Beck", riverClass: "river" },
    ),

    // --- Hedges and tree belts ---
    mk("treeline", smooth([[120, 1660], [300, 1645], [480, 1632], [690, 1640], [885, 1652]]), { treeClass: "hedge" }),
    mk("treeline", smooth([[480, 1632], [472, 1760], [450, 1880], [440, 2000]]), { treeClass: "hedge" }),
    mk("treeline", smooth([[690, 1640], [700, 1780], [690, 1900], [705, 2000]]), { treeClass: "hedge" }),
    mk("treeline", smooth([[1000, 1760], [1150, 1745], [1330, 1760]]), { treeClass: "hedge" }),
    mk("treeline", smooth([[70, 1312], [220, 1346], [330, 1392], [440, 1440], [540, 1472]]), { treeClass: "belt" }),

    // --- Roads ---
    road(
      "major",
      [
        [0, 1347], [90, 1349], [224, 1382], [436, 1475], [628, 1532], [782, 1545], [905, 1537],
        [1090, 1477], [1347, 1359], [1629, 1263], [1770, 1241], [2000, 1234],
      ],
      "A71",
    ),
    road(
      "secondary",
      [
        [1096, 0], [1094, 205], [1079, 388], [1092, 513], [1118, 690], [1092, 904], [1038, 1049],
        [965, 1189], [918, 1366], [908, 1430], [905, 1537], [910, 1650], [960, 1860], [1003, 2000],
      ],
      "B3120",
    ),
    // Farm lane from Kirk Farm to the B road.
    road("minor", [[722, 602], [795, 600], [900, 609], [1041, 656], [1118, 690]]),
    // Hamlet lane.
    road("minor", [[908, 1430], [840, 1432], [770, 1425], [705, 1440]]),
    // Footpath loop around the farm clearing.
    road("path", [[795, 600], [832, 590], [850, 560], [842, 535], [818, 526], [792, 548]]),
    // Path climbing to Raven Knoll from the B road.
    road("path", [[1094, 205], [1180, 250], [1270, 235], [1360, 262], [1440, 300], [1520, 318], [1575, 330]]),

    // --- Kirk Farm ---
    building(730, 560, 58, 19),
    building(760, 538, 27, 17),
    building(735, 628, 39, 23),
    building(778, 618, 13, 36),

    // --- Brackenford hamlet ---
    building(850, 1395, 28, 22),
    building(805, 1392, 24, 28),
    building(755, 1390, 34, 24),
    building(830, 1450, 30, 26),
    building(775, 1452, 26, 30),
    building(725, 1455, 28, 24),

    // --- Labels ---
    label(1585, 345, "Raven Knoll 182 m", 24),
    label(805, 1352, "Brackenford", 30),
    label(945, 572, "Kirk Farm", 26),
  ];

  return { version: 1, title: "Kirkenes", width: SIZE, height: SIZE, gridSpacing: 100, features };
}

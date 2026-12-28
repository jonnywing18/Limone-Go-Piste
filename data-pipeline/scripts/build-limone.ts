/**
 * Builds the Limone Piemonte (Riserva Bianca) routing network.
 *
 *   npm run data:refresh
 *
 * Input:  data-pipeline/limone/osm-ways.txt  (OpenStreetMap geometry, ODbL)
 *         OFFICIAL below                     (resort's own names + ratings)
 * Output: data-pipeline/snapshot/*.json
 *
 * Offline and deterministic. It fails rather than writing a broken network.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type P = [number, number, number]; // lon, lat, elevation
type Region = "limone-sole" | "quota-1400" | "limonetto";
type Difficulty = "blue" | "red" | "black";
interface Way { kind: "lift" | "run"; refs: string[]; name: string; type: string; osm: string; pts: P[] }

const ROOT = join(__dirname, "..");
const SOURCE = "OpenStreetMap contributors (ODbL) via OpenSkiMap; names and ratings: riservabianca.it";
const VERIFIED = "2026-12-28";

/** Rating the resort publishes for each piste number (it uses blue/red/black, no green). */
const OFFICIAL: Record<string, Difficulty> = {
  "7": "red", "13": "red", "15": "black", "15a": "black", "16": "black", "17": "red", "18": "red", "18a": "red",
  "19": "red", "19a": "red", "20": "red", "21 alta": "red", "21 bassa": "red", "22": "black", "24": "red",
  "26": "black", "27": "black", "28": "blue", "30": "red", "30a alta": "black", "30a bassa": "red", "30b": "red",
  "31": "black", "32": "red", "32a": "blue", "33": "black", "36": "red", "36a": "red", "37": "red", "37a": "black",
  "40": "red", "40a": "black",
};
/** Our piste ref -> the resort's status-board numbers. "Open" if any of them is open. */
const STATUS_ALIASES: Record<string, string[]> = {
  "15a": ["15a alta", "15a bassa"], "26": ["26 bassa"],
  "27": ["27 alta"], "40": ["40 alta", "40 bassa"],
};
/** Lifts skiers can't use for getting around (ski-school carpets). Drawn, never routed. */
const NOT_ROUTABLE = new Set(["L12"]);
/** Cabins and chairs. Speeds and queues are estimates: the resort does not publish them. */
const LIFT_SPEED: Record<string, number> = { gondola: 5, chair_lift: 2.4, platter: 2.5, magic_carpet: 0.7 };
const FAST_CHAIRS = new Set(["L8"]);
const WAIT_SECONDS: Record<string, number> = { gondola: 240, chair_lift: 240, platter: 150, magic_carpet: 60 };
const SKI_SPEED: Record<Difficulty, number> = { blue: 4.5, red: 5.5, black: 5 };

const JOIN_RADIUS = 22;
const R = 6371000, rad = Math.PI / 180;
const dist = (a: number[], b: number[]) => {
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const round = (n: number, d = 6) => Number(n.toFixed(d));

function parse(): Way[] {
  const text = readFileSync(join(ROOT, "limone", "osm-ways.txt"), "utf8");
  return text.split("\n").filter((l) => l && !l.startsWith("#")).map((line) => {
    const [kind, refs, name, type, osm, coords] = line.split("|");
    const pts = coords.trim().split(" ").map((c) => c.split(",").map(Number) as P);
    for (const p of pts) {
      if (p.length !== 3 || p.some(Number.isNaN)) throw new Error(`Bad point in ${name}: ${p}`);
      if (p[0] < 7.54 || p[0] > 7.61 || p[1] < 44.15 || p[1] > 44.2 || p[2] < 1000 || p[2] > 2100) throw new Error(`${name}: point outside Limone ${p}`);
    }
    // A mis-copied digit shows up as a sudden jump or an impossible gradient.
    for (let i = 1; i < pts.length; i++) {
      const d = dist(pts[i - 1], pts[i]), dz = Math.abs(pts[i][2] - pts[i - 1][2]);
      if (kind === "run" && (d > 260 || (d > 15 && dz / d > 1))) throw new Error(`${name} (${osm}): suspicious step ${d.toFixed(0)} m / ${dz.toFixed(0)} m at ${pts[i]}`);
    }
    return { kind: kind as Way["kind"], refs: refs ? refs.split(",") : [], name, type, osm, pts };
  });
}

/** Closest point on a polyline: distance, metres along it, and the interpolated point. */
function project(pts: P[], q: number[]) {
  const k = Math.cos(q[1] * rad);
  let best = { d: Infinity, along: 0, p: pts[0] }, acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const bx = (b[0] - a[0]) * k, by = b[1] - a[1], qx = (q[0] - a[0]) * k, qy = q[1] - a[1];
    const len2 = bx * bx + by * by;
    const t = len2 ? Math.max(0, Math.min(1, (qx * bx + qy * by) / len2)) : 0;
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] as P;
    const seg = dist(a, b), d = dist(p, q);
    if (d < best.d) best = { d, along: acc + seg * t, p };
    acc += seg;
  }
  return { ...best, length: acc };
}

function crossing(a: P, b: P, c: P, d: P): P | null {
  const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = d[0] - c[0], y2 = d[1] - c[1];
  const det = x1 * y2 - y1 * x2;
  if (Math.abs(det) < 1e-16) return null;
  const t = ((c[0] - a[0]) * y2 - (c[1] - a[1]) * x2) / det, u = ((c[0] - a[0]) * y1 - (c[1] - a[1]) * x1) / det;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  const z1 = a[2] + (b[2] - a[2]) * t, z2 = c[2] + (d[2] - c[2]) * u;
  return Math.abs(z1 - z2) > 15 ? null : [a[0] + x1 * t, a[1] + y1 * t, z1];
}

function slice(pts: P[], from: number, to: number, start: P, end: P): P[] {
  const out: P[] = [start];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += dist(pts[i - 1], pts[i]);
    if (acc > from + 3 && acc < to - 3) out.push(pts[i]);
  }
  out.push(end);
  return out;
}

/**
 * Short hops the survey does not draw: across a lift base, or between a lift's
 * top and the piste beside it. `confirmed: false` = the connection is known to
 * exist but its exact line is our estimate, and the app says so.
 */
interface Link { from: string; to: string; name: string; both?: boolean; confirmed?: boolean; statusRefs?: string[]; asPiste?: Difficulty; ref?: string }
const A: Record<string, [number, number]> = {
  gondolaBase: [7.5830181, 44.1974851], gondolaTop: [7.5945532, 44.1756308], maneggioBase: [7.5851498, 44.1982839],
  sanSecondoTop: [7.5874205, 44.1938222], maneggioRunTop: [7.5872156, 44.1942247], campoPrincipeTop: [7.5828548, 44.1976909], campoPrincipeBase: [7.5821078, 44.1983151],
  laghettiMid: [7.5952913, 44.1755794], soleRunMid: [7.592927, 44.175804], alpettaBase: [7.5940997, 44.1784349],
  easyTraverse: [7.5927477, 44.1784163], pancaniBase: [7.5852606, 44.1741171], lagoneMid: [7.5864359, 44.1742008],
  cabanairaTop: [7.5908424, 44.1594708], pancaniUpper: [7.5930694, 44.1590384], crestaEnd: [7.5739051, 44.1641804],
  cabanairaBase: [7.5720622, 44.1658332], caroselloBase: [7.5714951, 44.1661146], caroselloRunMid: [7.5692311, 44.165834],
  morelBase: [7.568778, 44.165742], caroselloRunUpper: [7.5693452, 44.1656181], tendaBase: [7.5691862, 44.1653306],
  tendaTop: [7.5603464, 44.1585533], segreTop: [7.5655509, 44.1583044], pastoriTop: [7.5636123, 44.156406],
  stradinaEnd: [7.5669247, 44.1631964], segreLower: [7.5692611, 44.1627406], morelTop: [7.5617858, 44.1662634],
  armandTop: [7.5615659, 44.1664184], limonettoMorelBase: [7.5536363, 44.1668364], pernanteBase: [7.552063, 44.1657102],
  pernanteRunLow: [7.5537203, 44.1658461], panTop: [7.5842979, 44.1717563], panRunTop: [7.5842923, 44.1721647],
  marroEnd: [7.5871233, 44.1905896], pancaniJunction: [7.5917835, 44.1630748], plateauTop: [7.5602974, 44.1583775],
};
const LINKS: Link[] = [
  { from: "gondolaBase", to: "maneggioBase", name: "Walk between gondola and Maneggio", both: true },
  { from: "campoPrincipeTop", to: "gondolaBase", name: "Walk to the gondola", both: true },
  { from: "gondolaBase", to: "campoPrincipeBase", name: "Walk to Campo Principe", both: true },
  { from: "sanSecondoTop", to: "maneggioRunTop", name: "Skate to the Maneggio piste" },
  { from: "gondolaTop", to: "laghettiMid", name: "Skate to Laghetti (17)" },
  { from: "gondolaTop", to: "soleRunMid", name: "Skate to Pian del Sole (13)", both: true },
  { from: "alpettaBase", to: "easyTraverse", name: "Skate towards Pian del Sole", both: true },
  { from: "lagoneMid", to: "pancaniBase", name: "Skate to the Pancani chair", both: true },
  { from: "cabanairaTop", to: "pancaniUpper", name: "Traverse to Pancani (21)", confirmed: false },
  { from: "cabanairaTop", to: "pancaniJunction", name: "Cabanaira – Taglio Niculin (26 alta)", confirmed: false, statusRefs: ["26 alta"], asPiste: "black", ref: "26 alta" },
  { from: "crestaEnd", to: "cabanairaBase", name: "Road back to Quota 1400" },
  { from: "cabanairaBase", to: "caroselloBase", name: "Walk between Cabanaira and Carosello chairs", both: true },
  { from: "caroselloBase", to: "caroselloRunMid", name: "Walk up to the Morel and Tenda chairs" },
  { from: "caroselloRunMid", to: "morelBase", name: "Skate to the Morel chair", both: true },
  { from: "caroselloRunUpper", to: "tendaBase", name: "Skate to the Colle di Tenda chair", both: true },
  { from: "tendaBase", to: "morelBase", name: "Skate to the Morel chair", both: true },
  { from: "tendaTop", to: "segreTop", name: "Eugenio Segre (30), upper part", confirmed: false, statusRefs: ["30"], asPiste: "red", ref: "30" },
  { from: "tendaTop", to: "pastoriTop", name: "Vallone dei Pastori (30a), upper part", confirmed: false, statusRefs: ["30a alta"], asPiste: "black", ref: "30a alta" },
  { from: "tendaTop", to: "plateauTop", name: "Skate to Plateau (30b)", both: true },
  { from: "stradinaEnd", to: "segreLower", name: "Stradina Gorba (32a), lower part", confirmed: false, statusRefs: ["32a"], asPiste: "blue", ref: "32a" },
  { from: "morelTop", to: "armandTop", name: "Skate to Giorgio Armand (33)", both: true },
  { from: "limonettoMorelBase", to: "pernanteBase", name: "Walk between the Limonetto chairs", both: true },
  { from: "pernanteRunLow", to: "pernanteBase", name: "Skate to the Pernante chair" },
  { from: "panTop", to: "panRunTop", name: "Skate to Panice (20)" },
  { from: "marroEnd", to: "maneggioRunTop", name: "Track to Maneggio", confirmed: false, statusRefs: ["16"] },
];

const regionOf = (p: number[]): Region =>
  p[0] < 7.5618 ? (p[1] < 44.1605 && p[0] > 7.5595 ? "quota-1400" : "limonetto") : p[0] < 7.5795 && p[1] < 44.1755 ? "quota-1400" : p[1] < 44.1625 && p[0] < 7.5905 ? "quota-1400" : "limone-sole";

function build() {
  const ways = parse();
  const runs = ways.filter((w) => w.kind === "run"), lifts = ways.filter((w) => w.kind === "lift");

  // 1. Every place where two things meet.
  const raw: P[] = [];
  for (const w of ways) raw.push(w.pts[0], w.pts[w.pts.length - 1]);
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++)
    for (let a = 1; a < runs[i].pts.length; a++) for (let b = 1; b < runs[j].pts.length; b++) {
      const x = crossing(runs[i].pts[a - 1], runs[i].pts[a], runs[j].pts[b - 1], runs[j].pts[b]);
      if (x) raw.push(x);
    }
  const elevationAt = (q: number[]) => ways.map((w) => project(w.pts, q)).sort((x, y) => x.d - y.d)[0].p[2];
  for (const [lon, lat] of Object.values(A)) raw.push([lon, lat, elevationAt([lon, lat])]);

  // 2. Merge near-identical ones into nodes. Lift stations win the label.
  const nodes: { id: string; p: P; label: string }[] = [];
  const near = (q: number[], r = JOIN_RADIUS) => nodes.map((n) => ({ n, d: dist(n.p, q) })).filter((x) => x.d <= r).sort((a, b) => a.d - b.d)[0]?.n;
  for (const p of raw) if (!near(p)) nodes.push({ id: `n${nodes.length + 1}`, p, label: "" });
  const must = (q: number[]) => { const n = near(q, JOIN_RADIUS + 0.5); if (!n) throw new Error(`No node near ${q}`); return n; };
  for (const l of lifts) {
    must(l.pts[0]).label ||= `${l.name} (base)`;
    must(l.pts[l.pts.length - 1]).label ||= `${l.name} (top)`;
  }
  for (const n of nodes) n.label ||= `${runs.map((w) => ({ w, d: project(w.pts, n.p).d })).sort((a, b) => a.d - b.d)[0].w.name} junction`;

  // 3. Edges.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const edges: any[] = [], pisteFeatures: any[] = [], liftFeatures: any[] = [];
  const push = (e: any, pts: P[]) => {
    const g = pts.map((p) => [round(p[0]), round(p[1])]);
    edges.push({ ...e, region: regionOf(pts[Math.floor(pts.length / 2)]), crossValley: false, status: "unknown", geometry: g });
    return edges[edges.length - 1];
  };
  const len3 = (pts: P[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(dist(pts[i], p), p[2] - pts[i][2]), 0);
  const feature = (e: any, props: any) => ({ type: "Feature", geometry: { type: "LineString", coordinates: e.geometry }, properties: { id: e.id, name: e.name, region: e.region, statusRefs: e.statusRefs, distanceMetres: e.distanceMetres, source: SOURCE, lastVerified: VERIFIED, ...props } });

  runs.forEach((w, wi) => {
    const difficulty: Difficulty = OFFICIAL[w.refs[0]] ?? (w.type === "easy" ? "blue" : w.type === "advanced" ? "black" : "red");
    if (w.refs[0] && !OFFICIAL[w.refs[0]]) throw new Error(`No official rating for ${w.refs[0]}`);
    const cuts = nodes.map((n) => ({ n, ...project(w.pts, n.p) })).filter((c) => c.d <= JOIN_RADIUS).sort((a, b) => a.along - b.along);
    // Ends must be real ends even if a neighbouring node projects onto them.
    const kept = cuts.filter((c, i) => i === 0 || c.along - cuts[i - 1].along > 12 || i === cuts.length - 1);
    const statusRefs = w.refs.flatMap((r) => STATUS_ALIASES[r] ?? [r]);
    const label = w.refs.length ? `${w.name} (${w.refs[0].replace(/ alta| bassa/, "")})` : w.name;
    for (let i = 1; i < kept.length; i++) {
      const a = kept[i - 1], b = kept[i];
      if (a.n === b.n) continue;
      const pts = slice(w.pts, a.along, b.along, a.n.p, b.n.p), d = len3(pts);
      const e = push({ id: `run-${w.osm}-${wi}-${i}`, type: "piste", name: label, fromNodeId: a.n.id, toNodeId: b.n.id, distanceMetres: Math.round(d), durationSeconds: Math.round(d / SKI_SPEED[difficulty]) + 5, startAltitudeMetres: Math.round(a.n.p[2]), endAltitudeMetres: Math.round(b.n.p[2]), difficulty, statusRefs, confirmed: true }, pts);
      pisteFeatures.push(feature(e, { difficulty, ref: w.refs[0] ?? null, confirmed: true }));
    }
  });
  for (const l of lifts) {
    const a = must(l.pts[0]), b = must(l.pts[l.pts.length - 1]), ref = l.refs[0];
    const pts: P[] = [a.p, ...l.pts.slice(1, -1), b.p], d = len3(pts);
    const speed = FAST_CHAIRS.has(ref) ? 5 : LIFT_SPEED[l.type];
    const liftType = l.type === "gondola" ? "gondola" : l.type === "chair_lift" ? "chairlift" : "drag_lift";
    const base = { type: "lift", liftType, statusRefs: [ref], distanceMetres: Math.round(d), durationSeconds: Math.round(d / speed), waitSeconds: WAIT_SECONDS[l.type], difficulty: "lift", confirmed: true };
    const e: any = { ...base, id: `lift-${ref}`, name: `${l.name} (${ref})`, fromNodeId: a.id, toNodeId: b.id, startAltitudeMetres: Math.round(a.p[2]), endAltitudeMetres: Math.round(b.p[2]) };
    const drawn = { ...e, region: regionOf(pts[Math.floor(pts.length / 2)]), geometry: pts.map((p) => [round(p[0]), round(p[1])]) };
    liftFeatures.push(feature(drawn, { liftType, ref, baseElevationMetres: e.startAltitudeMetres, topElevationMetres: e.endAltitudeMetres }));
    if (NOT_ROUTABLE.has(ref)) continue;
    push(e, pts);
    if (l.type === "gondola") // The resort runs it both ways: up from the village and back down.
      push({ ...base, id: `lift-${ref}-down`, name: `${l.name} (${ref}), riding down`, fromNodeId: b.id, toNodeId: a.id, startAltitudeMetres: Math.round(b.p[2]), endAltitudeMetres: Math.round(a.p[2]) }, [...pts].reverse());
  }
  LINKS.forEach((k, i) => {
    const one = (from: string, to: string, suffix: string) => {
      const a = must(A[from]), b = must(A[to]);
      if (a === b) return;
      const d = dist(a.p, b.p), dz = b.p[2] - a.p[2];
      if (k.asPiste ? dz >= 0 || d > 600 : d > 450 || dz > 30) throw new Error(`Link ${k.name}: ${d.toFixed(0)} m, ${dz.toFixed(0)} m climb`);
      const speed = k.asPiste ? SKI_SPEED[k.asPiste] : dz > 6 ? 0.6 : dz < -8 ? 2.5 : 1.1;
      const e = push({ id: `link-${i}${suffix}`, type: k.asPiste ? "piste" : "link", name: k.name, fromNodeId: a.id, toNodeId: b.id, distanceMetres: Math.round(d), durationSeconds: Math.round(d / speed) + 10, startAltitudeMetres: Math.round(a.p[2]), endAltitudeMetres: Math.round(b.p[2]), difficulty: k.asPiste ?? "link", statusRefs: k.statusRefs ?? [], confirmed: k.confirmed !== false }, [a.p, b.p]);
      if (k.asPiste) pisteFeatures.push(feature(e, { difficulty: k.asPiste, ref: k.ref ?? null, confirmed: false }));
    };
    one(k.from, k.to, "");
    if (k.both) one(k.to, k.from, "-back");
  });

  // 4. Real places. Locations come from the resort and tourist-office listings
  //    ("top of the Cabanaira chair"), so they sit on that station.
  const POIS: [string, string, string, [number, number], string, number?][] = [
    ["chalet-vetta", "Chalet Vetta", "mountain_restaurant", A.gondolaTop, "At the top of the Severino Bottero gondola."],
    ["baita-2000", "Baita 2000", "mountain_restaurant", A.cabanairaTop, "At the top of the Cabanaira chair. Known for après-ski."],
    ["baita-al-sole", "Baita al Sole", "mountain_restaurant", [7.5879789, 44.1806038], "By the bottom of the Pian del Sole chair."],
    ["capanna-niculin", "Capanna Niculin", "mountain_restaurant", [7.5919342, 44.162472], "On the Pancani piste (21), about 1,866 m. Pin placed by altitude."],
    ["chalet-morel", "Chalet Morel", "mountain_restaurant", A.morelTop, "At the top of the Morel chairs."],
    ["la-grogia", "Chalet La Grogia", "restaurant", [7.5796383, 44.1795441], "By the bottom of the Belvedere chair."],
    ["chalet-1400", "Chalet 1400", "restaurant", A.tendaBase, "At the bottom of the Quota 1400 pistes. Pin is approximate."],
    ["il-maneggio", "Il Maneggio", "restaurant", A.maneggioBase, "At the Maneggio beginners' area in the village."],
    ["meet-gondola", "Gondola, village station", "meeting_point", A.gondolaBase, "Severino Bottero gondola, Limone village."],
    ["meet-1400", "Quota 1400, Cabanaira chair", "meeting_point", A.cabanairaBase, "Bottom of the Cabanaira chair at Quota 1400."],
    ["meet-limonetto", "Limonetto, Morel chair", "meeting_point", A.limonettoMorelBase, "Bottom of the Morel chair on the Limonetto side."],
    ["meet-pancani", "Pancani chair", "meeting_point", A.pancaniBase, "Bottom of the Pian del Leone – Pancani chair."],
  ];
  const poiFeatures = POIS.map(([id, name, type, at, description]) => {
    const n = nodes.map((x) => ({ x, d: dist(x.p, at) })).sort((a, b) => a.d - b.d)[0].x;
    return { type: "Feature", geometry: { type: "Point", coordinates: at }, properties: { id, name, type, altitudeMetres: Math.round(elevationAt(at)), region: regionOf(at), description, suitableMeetingPoint: true, nodeId: n.id, source: "riservabianca.it, limoneturismo.it" } };
  });

  const graph = { nodes: nodes.map((n) => ({ id: n.id, label: n.label, lon: round(n.p[0]), lat: round(n.p[1]), altitude: Math.round(n.p[2]), region: regionOf(n.p), connector: false })), edges };
  return { graph, pisteFeatures, liftFeatures, poiFeatures, must };
}

const { graph, pisteFeatures, liftFeatures, poiFeatures } = build();

// 5. Self-check: nothing may be stranded.
const reach = (start: string, forward: boolean) => {
  const seen = new Set([start]), queue = [start];
  while (queue.length) {
    const id = queue.pop()!;
    for (const e of graph.edges) { const [f, t] = forward ? [e.fromNodeId, e.toNodeId] : [e.toNodeId, e.fromNodeId]; if (f === id && !seen.has(t)) { seen.add(t); queue.push(t); } }
  }
  return seen;
};
const start = graph.edges.find((e) => e.id === "lift-L2")!.fromNodeId;
const out = reach(start, true), back = reach(start, false);
const stranded = graph.nodes.filter((n) => graph.edges.some((e) => e.fromNodeId === n.id || e.toNodeId === n.id) && (!out.has(n.id) || !back.has(n.id)));
for (const e of graph.edges) if (e.type === "piste" && e.endAltitudeMetres > e.startAltitudeMetres + 6) throw new Error(`Piste runs uphill: ${e.name} ${e.id} ${e.startAltitudeMetres}->${e.endAltitudeMetres}`);
console.log(`nodes ${graph.nodes.length}, edges ${graph.edges.length}, pistes ${pisteFeatures.length} pieces, lifts ${liftFeatures.length}, places ${poiFeatures.length}`);
if (stranded.length) { for (const n of stranded) console.error("STRANDED", n.id, n.label, n.lon, n.lat, n.altitude, "out", out.has(n.id), "back", back.has(n.id)); process.exitCode = 1; }

const dir = join(ROOT, "snapshot");
mkdirSync(dir, { recursive: true });
const write = (f: string, d: unknown) => writeFileSync(join(dir, f), JSON.stringify(d));
const fc = (features: unknown[]) => ({ type: "FeatureCollection", features });
write("graph.json", graph); write("pistes.json", fc(pisteFeatures)); write("lifts.json", fc(liftFeatures)); write("pois.json", fc(poiFeatures));
write("meta.json", { generatedAt: VERIFIED, source: SOURCE, lastVerified: VERIFIED, counts: { nodes: graph.nodes.length, pistes: pisteFeatures.length, lifts: liftFeatures.length, pois: poiFeatures.length } });

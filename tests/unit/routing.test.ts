import { beforeEach, describe, expect, it } from "vitest";
import { graphIndex as graph } from "@/lib/routing/graphInstance";
import { allowedDifficulties } from "@/lib/routing/graph";
import { calculateRoute, calculateRouteOptions, levelForAbility } from "@/lib/routing/router";
import { interpolateAlongLine } from "@/lib/geo/polyline";
import { haversineDistanceMetres } from "@/lib/geo/haversine";
import { pois, poiFeatureCollection } from "@/lib/data/snapshot";
import type { Ability, RouteMode } from "@/types";
import { TODAY } from "../fixtures-status";

const at = (lon: number, lat: number) => ({ lon, lat });
const P = {
  village: at(7.583, 44.1975), sole: at(7.588, 44.1806), q1400: at(7.57206, 44.16583), limonetto: at(7.55364, 44.16684),
  alpettaTop: at(7.60343, 44.16931), pancani: at(7.59, 44.1672), pancaniLower: at(7.5879, 44.17), paris: at(2.35, 48.85),
};
const go = (from: { lon: number; lat: number }, to: { lon: number; lat: number }, ability: Ability = "expert", mode: RouteMode = "quickest", acceptedHardWarning = false) => calculateRoute(graph, { from, to, ability, mode, acceptedHardWarning });
const ok = (r: ReturnType<typeof go>) => { if (!r.ok) throw new Error(r.failure.message); return r.route; };
const names = (r: ReturnType<typeof go>) => ok(r).steps.map((s) => s.name).join(" > ");

beforeEach(() => graph.setStatuses({}));

describe("the Limone network", () => {
  it("only lets pistes go down and lifts go up (except riding the gondola down)", () => {
    for (const e of graph.edges) {
      if (e.type === "piste") expect(e.endAltitudeMetres, e.name).toBeLessThanOrEqual(e.startAltitudeMetres + 6);
      if (e.type === "lift" && e.id !== "lift-L2-down") expect(e.endAltitudeMetres, e.name).toBeGreaterThan(e.startAltitudeMetres);
    }
  });
  it("joins end to end with no gaps", () => {
    for (const e of graph.edges) {
      const a = graph.node(e.fromNodeId)!, b = graph.node(e.toNodeId)!;
      expect(haversineDistanceMetres(e.geometry[0], [a.lon, a.lat]), e.name).toBeLessThan(2);
      expect(haversineDistanceMetres(e.geometry[e.geometry.length - 1], [b.lon, b.lat]), e.name).toBeLessThan(2);
    }
  });
  it("matches the resort's published altitudes to within 45 m", () => {
    const official: Record<string, [number, number]> = { L2: [1077, 1674], L3: [1521, 1762], L4: [1593, 2025], L6: [1350, 1710], L8: [1575, 2085], L9: [1378, 1972], L10: [1386, 1462], L11: [1405, 1835], L13: [1401, 1582], L14: [1348, 1582], L15: [1360, 1742] };
    for (const [ref, [low, high]] of Object.entries(official)) {
      const e = graph.edges.find((x) => x.id === `lift-${ref}`)!;
      expect(Math.abs(e.startAltitudeMetres - low), ref).toBeLessThan(45);
      expect(Math.abs(e.endAltitudeMetres - high), ref).toBeLessThan(45);
    }
  });
  it("gets an expert between every pair of places when everything is open", () => {
    const spots = poiFeatureCollection.features.map((f) => at(f.geometry.coordinates[0], f.geometry.coordinates[1]));
    expect(pois.length).toBe(12);
    for (const a of spots) for (const b of spots) if (a !== b) expect(go(a, b).ok).toBe(true);
  });
});

describe("real journeys", () => {
  it("village to Quota 1400 uses the gondola, Pancani chair and Cabanaira", () => {
    expect(names(go(P.village, P.q1400))).toMatch(/L2.*L3.*Lagone.*L8.*Cabanaira/);
  });
  it("Quota 1400 to Limonetto is one Morel chair away", () => expect(names(go(P.q1400, P.limonetto))).toMatch(/L13.*Morel/));
  it("carries on down the piste you're on instead of sending you back to its start", () => {
    const r = ok(go(P.pancani, P.pancaniLower));
    expect(r.liftCount).toBe(0);
    expect(r.totalDistanceMetres).toBeLessThan(700);
    expect(r.steps[0].name).toContain("(21)");
  });
  it("sends you round by lift when they're behind you on the same piste", () => expect(ok(go(P.pancaniLower, P.pancani)).liftCount).toBeGreaterThan(0));
  it("meets someone on a chairlift at the top", () => {
    const chair = graph.edges.find((e) => e.id === "lift-L4")!;
    const [lon, lat] = interpolateAlongLine(chair.geometry, 0.35);
    const r = ok(go(P.sole, { lon, lat }));
    expect(r.destinationNote).toContain("Alpetta (L4)");
    expect(r.steps.at(-1)!.endAltitudeMetres).toBeGreaterThan(2000);
  });
  it("lets someone already on a chair ride it to the top, with no queue", () => {
    const chair = graph.edges.find((e) => e.id === "lift-L9")!;
    const [lon, lat] = interpolateAlongLine(chair.geometry, 0.3);
    const first = ok(go({ lon, lat }, P.pancani)).steps[0];
    expect(first.name).toContain("L9");
    expect(first.waitSeconds).toBe(0);
  });
  it("fewest-lifts never takes more lifts than quickest", () => expect(ok(go(P.limonetto, P.alpettaTop, "expert", "fewest-lifts")).liftCount).toBeLessThanOrEqual(ok(go(P.limonetto, P.alpettaTop)).liftCount));
  it("says so when someone isn't in Limone", () => { const r = go(P.q1400, P.paris); expect(!r.ok && r.failure.reason).toBe("outside-graph"); });
  it("draws one unbroken line", () => {
    const line = ok(go(P.village, P.limonetto)).steps.flatMap((s) => s.geometry);
    for (let i = 1; i < line.length; i++) expect(haversineDistanceMetres(line[i - 1], line[i])).toBeLessThan(700);
  });
});

describe("ability", () => {
  it("maps levels to pistes", () => { expect(allowedDifficulties("beginner")).toEqual(["green", "blue"]); expect(allowedDifficulties("intermediate")).not.toContain("black"); });
  it("asks an intermediate before sending them down the black back to Quota 1400", () => {
    const r = ok(go(P.sole, P.q1400, "intermediate"));
    expect(r.abilityWarning).toBe(true);
    expect(r.hardestDifficulty).toBe("black");
    expect(ok(go(P.sole, P.q1400, "intermediate", "quickest", true)).abilityWarning).toBe(false);
  });
  it("never sends a beginner onto a red without asking", () => { const r = ok(go(P.sole, P.limonetto, "beginner")); expect(r.abilityWarning).toBe(true); });
});

describe("easy, medium and hard options", () => {
  const options = (from: { lon: number; lat: number }, to: { lon: number; lat: number }) => { const r = calculateRouteOptions(graph, { from, to }); if (!r.ok) throw new Error(r.failure.message); return r; };
  it("keeps each option within its colours", () => {
    const rank = { green: 0, blue: 1, red: 2, black: 3 };
    for (const [a, b] of [[P.village, P.q1400], [P.q1400, P.limonetto], [P.limonetto, P.sole], [P.pancani, P.village]]) {
      const { options: o } = options(a, b);
      if (o.easy) expect(rank[o.easy.hardestDifficulty ?? "green"]).toBeLessThanOrEqual(1);
      if (o.medium) expect(rank[o.medium.hardestDifficulty ?? "green"]).toBeLessThanOrEqual(2);
      expect(o.hard).not.toBeNull();
      if (o.medium && o.hard) expect(o.hard.etaMinutesHigh).toBeLessThanOrEqual(o.medium.etaMinutesHigh);
    }
  });
  it("offers only Hard from Sole back to Quota 1400", () => {
    const { options: o } = options(P.sole, P.q1400);
    expect(o.easy).toBeNull();
    expect(o.medium).toBeNull();
    expect(o.hard?.hardestDifficulty).toBe("black");
  });
  it("finds a blue-only way down Carosello, and says when a harder option is the same route", () => {
    const r = options(at(7.5704909, 44.1636736), at(7.5714951, 44.1661146));
    expect(r.options.easy?.hardestDifficulty).toBe("blue");
    expect(r.sameAs.medium).toBe("easy");
  });
  it("Quota 1400 to Limonetto works at Medium but not Easy", () => {
    const { options: o } = options(P.q1400, P.limonetto);
    expect(o.easy).toBeNull();
    expect(o.medium?.hardestDifficulty).toBe("red");
  });
  it("starts people at their own level", () => {
    expect([levelForAbility("beginner"), levelForAbility("intermediate"), levelForAbility("advanced"), levelForAbility("expert")]).toEqual(["easy", "medium", "hard", "hard"]);
  });
  it("reports closures instead of an empty list", () => {
    graph.setStatuses({ ...TODAY, L9: "closed" });
    const r = calculateRouteOptions(graph, { from: P.q1400, to: P.sole });
    expect(!r.ok && r.failure.reason).toBe("closed");
  });
});

describe("closures", () => {
  it("uses only what's open today", () => {
    graph.setStatuses(TODAY);
    for (const [a, b] of [[P.village, P.q1400], [P.q1400, P.sole], [P.sole, P.village], [P.q1400, P.limonetto], [P.limonetto, P.alpettaTop], [P.limonetto, P.village]]) {
      expect(ok(go(a, b)).steps.every((s) => s.status !== "closed")).toBe(true);
    }
  });
  it("names the closure when there's no way through", () => {
    graph.setStatuses({ ...TODAY, L9: "closed" });
    const r = go(P.q1400, P.sole);
    expect(!r.ok && r.failure.reason).toBe("closed");
    expect(!r.ok && r.failure.message).toContain("Cabanaira (L9)");
  });
  it("admits what it doesn't know", () => expect(ok(go(P.village, P.q1400)).hasUnknownStatus).toBe(true));
});

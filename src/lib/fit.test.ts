import { Encoder, Profile } from "@garmin/fitsdk";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { PlanDay, Run, RunPlan } from "../db/types";
import { parseFit } from "./fit";
import { bestEfforts, detectIntervals, detectZone, findExisting, matchPlan, personalBests, recognize, storedZone, zoneSeconds, type FitActivity, type FitLap } from "./fitAnalysis";
import { expandArchive } from "./fitFiles";
import { boundsFromMax } from "./hrZones";

const MAX = boundsFromMax(190); // Zone 2: 114–133, Zone 3 ab 133, Zone 4 ab 152
const START = new Date("2026-12-20T08:00:00Z");

interface Spec {
  sport?: string; subSport?: string; type?: string;
  seconds: number; meters: number; avgHr?: number;
  hr?: (t: number) => number;
  laps?: { seconds: number; meters: number; intensity?: string }[];
  lengths?: { seconds: number; stroke: string; type?: string }[];
  poolLength?: number;
  tiz?: { bounds: number[]; seconds?: number[] };
}

function encode(s: Spec): Uint8Array {
  const enc = new Encoder();
  // Die Typen des SDK kennen die Felder nicht einzeln
  const e = { onMesg: (n: number, m: Record<string, unknown>) => enc.onMesg(n, m as never), close: () => enc.close() };
  e.onMesg(Profile.MesgNum.FILE_ID, { type: s.type ?? "activity", manufacturer: "garmin", product: 1, serialNumber: 1234, timeCreated: START });
  if (s.hr) for (let t = 0; t <= s.seconds; t += 5) e.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(START.getTime() + t * 1000), heartRate: s.hr(t), distance: (s.meters * t) / s.seconds });
  let t = 0;
  for (const l of s.laps ?? []) {
    e.onMesg(Profile.MesgNum.LAP, { timestamp: new Date(START.getTime() + (t + l.seconds) * 1000), startTime: new Date(START.getTime() + t * 1000), totalTimerTime: l.seconds, totalElapsedTime: l.seconds, totalDistance: l.meters, intensity: l.intensity });
    t += l.seconds;
  }
  t = 0;
  for (const l of s.lengths ?? []) {
    e.onMesg(Profile.MesgNum.LENGTH, { timestamp: new Date(START.getTime() + (t + l.seconds) * 1000), startTime: new Date(START.getTime() + t * 1000), totalTimerTime: l.seconds, totalElapsedTime: l.seconds, swimStroke: l.stroke, lengthType: l.type ?? "active" });
    t += l.seconds;
  }
  if (s.tiz) e.onMesg(Profile.MesgNum.TIME_IN_ZONE, {
    timestamp: START, referenceMesg: "session", referenceIndex: 0, hrZoneHighBoundary: s.tiz.bounds, timeInHrZone: s.tiz.seconds, hrCalcType: "percentLthr",
  });
  e.onMesg(Profile.MesgNum.SESSION, {
    timestamp: new Date(START.getTime() + s.seconds * 1000), startTime: START, sport: s.sport ?? "running", subSport: s.subSport ?? "generic",
    totalTimerTime: s.seconds, totalElapsedTime: s.seconds, totalDistance: s.meters, avgHeartRate: s.avgHr, poolLength: s.poolLength,
  });
  return e.close();
}

const parsed = (s: Spec) => {
  const r = parseFit(encode(s));
  if (!r.ok) throw new Error(r.reason);
  return r.activity;
};

describe("parseFit", () => {
  it("Lauf: Sportart, Dauer, Distanz, Puls, Tag", () => {
    const a = parsed({ seconds: 2700, meters: 7500, avgHr: 128, hr: () => 128 });
    expect(a).toMatchObject({ sport: "run", seconds: 2700, km: 7.5, avgHr: 128, date: "2026-12-20", key: "2026-12-20T08:00:00.000Z|1234" });
    expect(a.hr.length).toBeGreaterThan(500);
  });
  it("Rad indoor und outdoor", () => {
    expect(parsed({ sport: "cycling", subSport: "indoorCycling", seconds: 1800, meters: 15000 }).sport).toBe("bike_indoor");
    expect(parsed({ sport: "cycling", subSport: "road", seconds: 1800, meters: 15000 }).sport).toBe("bike_outdoor");
  });
  it("Schwimmen: Bahnen, Stil, Pausen zählen nicht", () => {
    const lengths = [...Array(40)].map((_, i) => ({ seconds: 30, stroke: i < 36 ? "freestyle" : "breaststroke" }));
    const a = parsed({ sport: "swimming", subSport: "lapSwimming", seconds: 1500, meters: 1000, poolLength: 25, lengths: [...lengths, { seconds: 300, stroke: "freestyle", type: "idle" }] });
    expect(a).toMatchObject({ sport: "swim", poolLength: 25, laps: 40, km: 1, seconds: 1200, swimStyle: "freestyle" });
  });
  it("Krafttraining und Tagesdaten werden übersprungen, Müll erkannt", () => {
    expect(parseFit(encode({ sport: "training", seconds: 3000, meters: 0 }))).toEqual({ ok: false, reason: "Krafttraining trägst du direkt in der App ein." });
    expect(parseFit(encode({ type: "monitoringB", seconds: 100, meters: 0 })).ok).toBe(false);
    expect(parseFit(new Uint8Array([1, 2, 3, 4]))).toEqual({ ok: false, reason: "Keine .fit-Datei." });
  });
});

describe("Zonen", () => {
  const hr = (f: (t: number) => number, sec = 2700) => [...Array(sec / 5 + 1)].map((_, i) => ({ t: i * 5, hr: f(i * 5) }));
  it("Zone-2-Lauf: Aufwärmphase verfälscht die Zone nicht", () => {
    const h = hr((t) => (t < 300 ? 100 + t / 10 : 128));
    expect(detectZone(h, MAX)).toBe(2);
    const zs = zoneSeconds(h, MAX);
    expect(zs.reduce((a, b) => a + b, 0)).toBe(2700);
    expect(zs[1]).toBeGreaterThan(2400);
  });
  it("Tempolauf in Zone 3, ohne Puls keine Zone", () => {
    expect(detectZone(hr(() => 145), MAX)).toBe(3);
    expect(detectZone([], MAX)).toBeNull();
  });
});

describe("detectIntervals", () => {
  const lap = (seconds: number, km: number, intensity: string | null = null): FitLap => ({ seconds, km, avgHr: null, intensity });
  it("strukturiertes Training: Arbeit und Pause aus den Runden", () => {
    const laps = [lap(600, 1.6, "warmup"), ...[...Array(6)].flatMap(() => [lap(180, 0.8, "active"), lap(120, 0.25, "rest")]), lap(600, 1.5, "cooldown")];
    expect(detectIntervals(laps)).toEqual({ intervals: [...Array(6)].map(() => ({ km: 0.8, seconds: 180 })), pauseSeconds: 120 });
  });
  it("manuelle Runden im Wechsel schnell/langsam", () => {
    const laps = [lap(600, 1.6), lap(240, 1), lap(180, 0.3), lap(238, 1), lap(180, 0.3), lap(242, 1), lap(180, 0.3), lap(240, 1), lap(500, 1.3)];
    expect(detectIntervals(laps)?.intervals).toHaveLength(4);
  });
  it("gleichmäßige Auto-Runden sind keine Intervalle", () => {
    expect(detectIntervals([...Array(8)].map((_, i) => lap(360 + (i % 2) * 8, 1)))).toBeNull();
    expect(detectIntervals([lap(2700, 7.5)])).toBeNull();
  });
});

const plan = (o: Partial<RunPlan>): RunPlan => ({
  id: 1, name: "Zone 2", order: 0, sport: "run", swimStyle: null, targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null,
  hrZone: 2, incrementType: null, incrementValue: null, targetCap: null, lastIncreaseOn: null, ...o,
});
const PLANS = [
  plan({}), plan({ id: 2, name: "Tempo", hrZone: 3, order: 1 }), plan({ id: 3, name: "Intervalle", targetKind: "intervals", hrZone: null, order: 2 }),
  plan({ id: 4, name: "Locker radeln", sport: "bike_indoor", hrZone: null, order: 3 }),
];
const day = (items: [string, number][]): PlanDay => ({ date: "2026-12-20", seq: 6, items: items.map(([id, ref]) => ({ id, ref: { kind: "runPlan", id: ref }, status: "planned", label: PLANS.find((p) => p.id === ref)!.name })) });

describe("matchPlan", () => {
  const act = { date: "2026-12-20", sport: "run" as const };
  it("Zone erkannt: passende Art, geplanter Termin wird erledigt", () => {
    expect(matchPlan(act, { zone: 2, intervals: null }, PLANS, [day([["a", 1]])])).toEqual({ runPlanId: 1, planItemId: "a", plannedOther: null });
    expect(matchPlan(act, { zone: 3, intervals: null }, PLANS, [])).toEqual({ runPlanId: 2, planItemId: null, plannedOther: null });
  });
  it("Intervalle zur Intervall-Art; geplant war etwas anderes", () => {
    expect(matchPlan(act, { zone: 4, intervals: [{ km: 1, seconds: 240 }] }, PLANS, [day([["a", 1]])])).toEqual({ runPlanId: 3, planItemId: null, plannedOther: "Zone 2" });
  });
  it("keine passende Zone: Art ohne Zone, sonst keine; schon vergebene Termine zählen nicht", () => {
    expect(matchPlan({ date: "2026-12-20", sport: "bike_indoor" }, { zone: 3, intervals: null }, PLANS, []).runPlanId).toBe(4);
    expect(matchPlan(act, { zone: 5, intervals: null }, PLANS, []).runPlanId).toBeNull();
    expect(matchPlan(act, { zone: 2, intervals: null }, PLANS, [day([["a", 1]])], new Set(["a"])).planItemId).toBeNull();
  });
});

describe("matchPlan nach Ziel", () => {
  // Wie bei vielen: Arten ohne Zone, unterschieden nur über Dauer bzw. Distanz
  const LOOSE = [
    plan({ id: 10, name: "Run", hrZone: null, targetValue: 2700, order: 0 }),
    plan({ id: 11, name: "Longrun", hrZone: null, targetKind: "distance", targetValue: 15, order: 1 }),
    plan({ id: 12, name: "Zone 2", hrZone: 2, targetValue: 2700, order: 2 }),
  ];
  const run = (km: number, min: number) => ({ date: "2026-12-20", sport: "run" as const, km, seconds: min * 60 });
  it("langer Lauf ohne passende Zone landet beim Longrun, nicht bei der ersten Art ohne Zone", () => {
    expect(matchPlan(run(16, 95), { zone: 3, intervals: null }, LOOSE, []).runPlanId).toBe(11);
    expect(matchPlan(run(7, 40), { zone: 3, intervals: null }, LOOSE, []).runPlanId).toBe(10);
  });
  it("Zone mit Ziel in der Nähe geht vor; weit weg gewinnt die Art ohne Zone mit passendem Ziel", () => {
    expect(matchPlan(run(7, 46), { zone: 2, intervals: null }, LOOSE, []).runPlanId).toBe(12);
    expect(matchPlan(run(15, 100), { zone: 2, intervals: null }, LOOSE, []).runPlanId).toBe(11);
  });
  it("passt nichts in die Nähe, bleibt die Einheit ohne Art", () => {
    expect(matchPlan(run(1.5, 10), { zone: 1, intervals: null }, LOOSE, []).runPlanId).toBeNull();
    // Mit passender Zone aber trotzdem dorthin
    expect(matchPlan(run(1.5, 10), { zone: 2, intervals: null }, LOOSE, []).runPlanId).toBe(12);
  });
  it("heute Geplantes geht vor, wenn es passt", () => {
    const today: PlanDay = { date: "2026-12-20", seq: 0, items: [{ id: "x", ref: { kind: "runPlan", id: 10 }, status: "planned", label: "Run" }] };
    expect(matchPlan(run(9, 55), { zone: 3, intervals: null }, LOOSE, [today])).toEqual({ runPlanId: 10, planItemId: "x", plannedOther: null });
    // Viel länger als geplant: Longrun, der Termin bleibt offen
    expect(matchPlan(run(15, 90), { zone: 3, intervals: null }, LOOSE, [today])).toEqual({ runPlanId: 11, planItemId: null, plannedOther: "Run" });
  });
});

describe("recognize und findExisting", () => {
  it("Anteil locker aus der Pulskurve", () => {
    const a = parsed({ seconds: 2700, meters: 7500, hr: (t) => (t < 2160 ? 125 : 160) });
    const r = recognize(a, MAX);
    expect(r.zone).toBe(2);
    expect(r.easyPercent).toBe(80);
    expect(recognize(a, null)).toMatchObject({ zone: null, zoneSeconds: null, easyPercent: null });
  });
  it("Zonen der Uhr gehen vor (Forerunner nach Laktatschwelle): Puls 138 ist Zone 2, nicht Zone 3", () => {
    const bounds = [104, 124, 144, 165, 185, 208];
    const a = parsed({ seconds: 3489, meters: 5640, avgHr: 138, hr: () => 138, tiz: { bounds, seconds: [2, 220, 2634, 634, 0, 0] } });
    expect(a.watchZones).toEqual({ bounds, seconds: [222, 2634, 634, 0, 0] });
    expect(recognize({ ...a, watchZones: null }, MAX).zone).toBe(3);
    expect(recognize(a, MAX)).toMatchObject({ zone: 2, watchZones: true, zoneSeconds: [222, 2634, 634, 0, 0], easyPercent: 82 });
    // Auch ohne Max-HF in der App
    expect(recognize(a, null).zone).toBe(2);
    // Ohne Sekunden der Uhr: aus der Pulskurve mit den Grenzen der Uhr
    const b = parsed({ seconds: 1800, meters: 0, hr: () => 130, tiz: { bounds } });
    expect(recognize(b, null)).toMatchObject({ zone: 2, easyPercent: 100 });
    // Unsinnige Grenzen werden ignoriert
    expect(parsed({ seconds: 1800, meters: 0, hr: () => 130, tiz: { bounds: [150, 140, 130, 120, 110, 100] } }).watchZones).toBeNull();
  });
  it("schon importiert oder von Hand eingetragen", () => {
    const run = (o: Partial<Run>): Run => ({ id: 1, date: "2026-12-20", km: 7.5, seconds: 2650, note: null, sport: "run", avgHr: null, swimStyle: null, poolLength: null, laps: null, hrZone: null, hrZoneMin: null, hrZoneMax: null, ...o });
    const a: Pick<FitActivity, "key" | "date" | "sport" | "seconds"> = { key: "k", date: "2026-12-20", sport: "run", seconds: 2700 };
    expect(findExisting(a, [run({ fitKey: "k" })])?.kind).toBe("imported");
    expect(findExisting(a, [run({})])?.kind).toBe("manual");
    expect(findExisting(a, [run({ seconds: 1200 })])).toBeNull();
    expect(findExisting(a, [run({ sport: "bike_indoor" })])).toBeNull();
  });
});

describe("expandArchive", () => {
  it(".fit aus ZIP und ZIP in ZIP, anderes wird ignoriert", async () => {
    const fit = encode({ seconds: 60, meters: 200 });
    const inner = zipSync({ "a.fit": fit, "notes.json": new Uint8Array([1]) });
    const outer = zipSync({ "DI_CONNECT/x.zip": inner, "b.FIT": fit });
    const out = await expandArchive("export.zip", outer);
    expect(out.map((x) => x.name).sort()).toEqual(["a.fit", "b.FIT"]);
    expect(parseFit(out[0].bytes).ok).toBe(true);
  });
});

describe("Bestzeiten", () => {
  // 12 km: 2 km locker (6:00/km), 5 km schnell (4:48/km), Rest locker; Messpunkt jede Sekunde
  const track: { t: number; m: number }[] = [];
  let m = 0;
  for (let t = 0; m < 12000; t++) {
    track.push({ t, m });
    m += m >= 2000 && m < 7000 ? 1000 / 288 : 1000 / 360;
  }
  it("schnellster Abschnitt mitten im Lauf, längere Strecken fehlen", () => {
    const b = bestEfforts(track);
    expect(b.map((x) => x.km)).toEqual([1, 5, 10]);
    expect(b[0].seconds).toBeCloseTo(288, -0.5);
    expect(b[1].seconds).toBeGreaterThanOrEqual(1439);
    expect(b[1].seconds).toBeLessThanOrEqual(1441);
    // 10 km: 5 schnelle + 5 lockere
    expect(b[2].seconds).toBeGreaterThanOrEqual(1440 + 1800 - 2);
    expect(b[2].seconds).toBeLessThanOrEqual(1440 + 1800 + 2);
  });
  it("GPS-Sprung ist keine Bestzeit; zu kurz gibt nichts", () => {
    expect(bestEfforts([{ t: 0, m: 0 }, { t: 60, m: 1200 }])).toEqual([]);
    expect(bestEfforts([{ t: 0, m: 0 }, { t: 100, m: 400 }])).toEqual([]);
  });
  it("beste je Strecke über alle Läufe, bei Gleichstand der frühere", () => {
    const r = (id: number, date: string, bests: { km: number; seconds: number }[], sport: "run" | "bike_indoor" = "run") =>
      ({ id, date, km: 10, seconds: 3000, sport, bests } as never);
    const pb = personalBests([r(1, "2026-11-01", [{ km: 5, seconds: 1500 }]), r(2, "2026-12-01", [{ km: 5, seconds: 1500 }, { km: 1, seconds: 270 }]), r(3, "2026-12-02", [{ km: 1, seconds: 200 }], "bike_indoor")]);
    expect(pb.map((b) => [b.label, b.seconds, b.runId])).toEqual([["1 km", 270, 2], ["5 km", 1500, 1]]);
  });
  it("Zone einer gespeicherten Einheit: Median der Zonen-Sekunden, sonst Puls", () => {
    expect(storedZone({ zoneSeconds: [600, 1500, 900, 0, 0], avgHr: null }, null)).toBe(2);
    expect(storedZone({ zoneSeconds: null, avgHr: 150 }, [104, 124, 144, 165, 185, 208])).toBe(3);
    expect(storedZone({ zoneSeconds: null, avgHr: null }, null)).toBeNull();
  });
});

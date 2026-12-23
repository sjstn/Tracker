import { describe, expect, it } from "vitest";
import type { Run, RunPlan } from "../db/types";
import { compareRuns, describeGuidance, historyRuns, sportHistory, raisedHint, guidance, lastComparable, nextTarget, progressionReset, zoneProgress } from "./endurance";

const plan = { id: 1, name: "Z2", order: 0, sport: "run", swimStyle: null, targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null,
  hrZone: 2, incrementType: "fixed", incrementValue: 300, targetCap: 3600, lastIncreaseOn: null } as RunPlan;
const run = (o: Partial<Run>): Run => ({ id: 1, date: "2026-12-14", km: 5.2, seconds: 2700, note: null, sport: "run", avgHr: 128, swimStyle: null,
  poolLength: null, laps: null, hrZone: 2, hrZoneMin: 114, hrZoneMax: 135, runPlanId: 1, ...o });

describe("lastComparable", () => {
  it("jüngste frühere Einheit derselben Art und Sportart", () => {
    expect(lastComparable([run({ id: 1 }), run({ id: 2, date: "2026-12-16" }), run({ id: 3, sport: "bike_indoor", date: "2026-12-17" })],
      { date: "2026-12-18", sport: "run", runPlanId: 1, swimStyle: null })?.id).toBe(2);
  });
  it("ohne Art nur Einheiten ohne Art", () => {
    expect(lastComparable([run({ id: 1, runPlanId: 1 })], { date: "2026-12-18", sport: "run", runPlanId: null, swimStyle: null })).toBeNull();
    expect(lastComparable([run({ id: 1, runPlanId: undefined })], { date: "2026-12-18", sport: "run", runPlanId: null, swimStyle: null })?.id).toBe(1);
  });
  it("Schwimmen nur gleicher Stil, sich selbst und spätere nicht", () => {
    expect(lastComparable([run({ id: 1, sport: "swim", swimStyle: "breaststroke" })], { date: "2026-12-18", sport: "swim", runPlanId: 1, swimStyle: "freestyle" })).toBeNull();
    expect(lastComparable([run({ id: 5, date: "2026-12-18" })], { id: 5, date: "2026-12-18", sport: "run", runPlanId: 1, swimStyle: null })).toBeNull();
    expect(lastComparable([run({ id: 6, date: "2026-12-20" })], { date: "2026-12-18", sport: "run", runPlanId: 1, swimStyle: null })).toBeNull();
  });
  it("Sportart der Art geändert: alte Sportart zählt nicht", () => {
    expect(lastComparable([run({ id: 1, sport: "run" })], { date: "2026-12-18", sport: "bike_outdoor", runPlanId: 1, swimStyle: null })).toBeNull();
  });
});

describe("compareRuns", () => {
  it("Tempo und Puls als Veränderung", () => {
    expect(compareRuns("bike_indoor", run({ sport: "bike_indoor", km: 17.4, seconds: 2700, avgHr: 134 }), 18, 2700, 128)).toEqual({ tempo: "+0,8 km/h", hr: "−6 Schläge" });
    expect(compareRuns("run", run({ km: 5, seconds: 1800 }), 5, 1740, null)).toEqual({ tempo: "−0:12 /km", hr: null });
    expect(compareRuns("swim", run({ sport: "swim", km: 1, seconds: 1280 }), 1, 1250, 131).tempo).toBe("−0:03 /100 m");
    expect(compareRuns("run", run({ km: 5, seconds: 1800, avgHr: 128 }), 5, 1800, 131)).toEqual({ tempo: "gleich", hr: "+3 Schläge" });
  });
});

describe("nextTarget", () => {
  it("steigert einmal pro Kalenderwoche bis zur Obergrenze", () => {
    expect(nextTarget(plan, { km: 5.2, seconds: 2700, date: "2026-12-14" }, "in")).toEqual({ targetValue: 3000, lastIncreaseOn: "2026-12-14", previousTarget: 2700 });
    expect(nextTarget({ ...plan, lastIncreaseOn: "2026-12-14" }, { km: 5.2, seconds: 3000, date: "2026-12-16" }, "in")).toBeNull();
    expect(nextTarget({ ...plan, lastIncreaseOn: "2026-12-13" }, { km: 5.2, seconds: 2700, date: "2026-12-14" }, "in")?.targetValue).toBe(3000);
    expect(nextTarget(plan, { km: 5.2, seconds: 2700, date: "2026-12-14" }, "high")).toBeNull();
    expect(nextTarget(plan, { km: 4, seconds: 2000, date: "2026-12-14" }, "in")).toBeNull();
    expect(nextTarget({ ...plan, targetValue: 3500 }, { km: 7, seconds: 3500, date: "2026-12-14" }, "in")?.targetValue).toBe(3600);
    expect(nextTarget({ ...plan, targetValue: 3600 }, { km: 7, seconds: 3600, date: "2026-12-14" }, "in")).toBeNull();
  });
  it("Prozent, Distanz, ohne Puls, ohne Steigerung", () => {
    expect(nextTarget({ ...plan, incrementType: "percent", incrementValue: 10 }, { km: 5.2, seconds: 2700, date: "2026-12-14" }, "in")?.targetValue).toBe(3000);
    expect(nextTarget({ ...plan, sport: "swim", targetKind: "distance", targetValue: 1.5, incrementValue: 0.1, targetCap: 2.5 }, { km: 1.5, seconds: 1900, date: "2026-12-14" }, null)?.targetValue).toBe(1.6);
    expect(nextTarget({ ...plan, incrementType: null }, { km: 5.2, seconds: 2700, date: "2026-12-14" }, "in")).toBeNull();
    expect(nextTarget(plan, { km: 5.2, seconds: 2700, date: "2026-12-14" }, null)?.targetValue).toBe(3000);
  });
});

describe("guidance", () => {
  it("Luft, knapp, zu hoch", () => {
    expect(guidance(plan, run({}))).toEqual({ kind: "more", km: 5.4, durationSec: 2700 });
    expect(guidance(plan, run({ km: 5, seconds: 2400 }))).toEqual({ kind: "more", km: 5.8, durationSec: 2700 });
    expect(guidance(plan, run({ avgHr: 132 }))).toEqual({ kind: "same", km: 5.2, durationSec: 2700 });
    expect(guidance(plan, run({ avgHr: 140 }))).toEqual({ kind: "less", km: 5, durationSec: 2700 });
  });
  it("Distanzziel als Zeit, freies Ziel mit Dauer der letzten Einheit", () => {
    expect(guidance({ ...plan, targetKind: "distance", targetValue: 5 }, run({ km: 5, seconds: 1920 }))).toEqual({ kind: "more", seconds: 1862, km: 5 });
    expect(guidance({ ...plan, targetKind: "none", targetValue: 0 }, run({ km: 5, seconds: 2400 }))).toEqual({ kind: "more", km: 5.2, durationSec: 2400 });
  });
  it("ohne Puls, ohne Zone, ohne letzte Einheit keine Orientierung", () => {
    expect(guidance(plan, run({ avgHr: null }))).toBeNull();
    expect(guidance({ ...plan, hrZone: null }, run({}))).toBeNull();
    expect(guidance(plan, run({ hrZoneMax: null }))).toBeNull();
    expect(guidance(plan, null)).toBeNull();
  });
});

describe("zoneProgress", () => {
  it("Schnitt der letzten 3 gegen 3 von vor mindestens 4 Wochen, nur in der Zone", () => {
    const old = ["2026-11-02", "2026-11-05", "2026-11-09"].map((date, i) => run({ id: 10 + i, date, km: 5, seconds: 2025 }));   // 405 s/km
    const now = ["2026-12-10", "2026-12-12", "2026-12-14"].map((date, i) => run({ id: 20 + i, date, km: 5, seconds: 1900 }));  // 380 s/km
    const high = run({ id: 30, date: "2026-12-15", km: 5, seconds: 1500, avgHr: 150 });
    expect(zoneProgress([...old, ...now, high])).toEqual({ before: 405, now: 380 });
    expect(zoneProgress(now)).toBeNull();
  });
});

describe("describeGuidance", () => {
  it("Sätze für mehr, gleich, weniger und Distanzziel", () => {
    const last = run({});
    expect(describeGuidance("run", { kind: "more", km: 5.4, durationSec: 2700 }, last))
      .toBe("Du hattest Luft: in 45 min sind etwa 5,4 km drin (letztes Mal 5,2 km bei Ø 128, Zone bis 135).");
    expect(describeGuidance("run", { kind: "same", km: 5.2, durationSec: 2700 }, last)).toBe("Gleiches Tempo wie letztes Mal: etwa 5,2 km in 45 min.");
    expect(describeGuidance("run", { kind: "less", km: 5, durationSec: 2700 }, last)).toBe("Letztes Mal zu hoch, heute etwas langsamer: etwa 5 km in 45 min.");
    expect(describeGuidance("swim", { kind: "more", seconds: 1862, km: 1.5 }, run({ sport: "swim", km: 1.5 })))
      .toBe("Du hattest Luft: 1.500 m sind in etwa 31:02 drin (letztes Mal Ø 128, Zone bis 135).");
  });
});

describe("Fixes aus der Prüfung", () => {
  it("nachgetragene Einheit aus einer früheren Woche steigert nicht noch einmal", () => {
    expect(nextTarget({ ...plan, lastIncreaseOn: "2026-12-15" }, { km: 5.2, seconds: 2700, date: "2026-12-09" }, "in")).toBeNull();
  });
  it("kleiner Prozent-Schritt steigert mindestens eine Rundungseinheit", () => {
    expect(nextTarget({ ...plan, targetValue: 600, incrementType: "percent", incrementValue: 2 }, { km: 2, seconds: 600, date: "2026-12-14" }, "in")?.targetValue).toBe(660);
    expect(nextTarget({ ...plan, sport: "swim", targetKind: "distance", targetValue: 0.5, incrementType: "percent", incrementValue: 1, targetCap: 1 }, { km: 0.5, seconds: 600, date: "2026-12-14" }, null)?.targetValue).toBe(0.525);
  });
  it("Hinweis nach Steigerung, bis die nächste Einheit eingetragen ist", () => {
    const raised = { ...plan, targetValue: 3000, previousTarget: 2700, lastIncreaseOn: "2026-12-14" };
    expect(raisedHint(raised, [run({ date: "2026-12-14" })])).toBe("letztes Mal 45 min geschafft");
    expect(raisedHint(raised, [run({ date: "2026-12-14" }), run({ id: 2, date: "2026-12-16" })])).toBeNull();
    expect(raisedHint({ ...raised, sport: "swim", targetKind: "distance", previousTarget: 1.5 }, [])).toBe("letztes Mal 1.500 m geschafft");
    expect(raisedHint(plan, [])).toBeNull();
  });
});

describe("historyRuns", () => {
  it("älteste zuerst, nur die aktuelle Sportart, ohne Einheiten ohne Tempo", () => {
    const runs = [run({ id: 1, date: "2026-12-16" }), run({ id: 2, date: "2026-12-10" }), run({ id: 3, sport: "bike_indoor" }), run({ id: 4, seconds: 0 })];
    expect(historyRuns({ sport: "run", swimStyle: null }, runs).map((r) => r.id)).toEqual([2, 1]);
  });
  it("Schwimmen: Stil der Art, sonst der zuletzt geschwommene", () => {
    const swims = [run({ id: 1, sport: "swim", swimStyle: "breaststroke", date: "2026-12-10" }), run({ id: 2, sport: "swim", swimStyle: "freestyle", date: "2026-12-12" }),
      run({ id: 3, sport: "swim", swimStyle: "breaststroke", date: "2026-12-14" })];
    expect(historyRuns({ sport: "swim", swimStyle: "freestyle" }, swims).map((r) => r.id)).toEqual([2]);
    expect(historyRuns({ sport: "swim", swimStyle: null }, swims).map((r) => r.id)).toEqual([1, 3]);
  });
  it("höchstens die letzten 60", () => {
    const many = Array.from({ length: 70 }, (_, i) => run({ id: i + 1 }));
    const h = historyRuns({ sport: "run", swimStyle: null }, many);
    expect([h.length, h[0].id]).toEqual([60, 11]);
  });
});

describe("Intervalle", () => {
  const iv = [{ km: 0.8, seconds: 200 }];
  it("letztes Mal: Intervalle nur mit Intervallen vergleichen", () => {
    const runs = [run({ id: 1, date: "2026-12-10", intervals: iv }), run({ id: 2, date: "2026-12-12", intervals: null })];
    const cur = { date: "2026-12-18", sport: "run" as const, runPlanId: 1, swimStyle: null };
    expect(lastComparable(runs, { ...cur, intervals: true })?.id).toBe(1);
    expect(lastComparable(runs, cur)?.id).toBe(2);
  });
  it("Verlauf zeigt die Form der jüngsten Einheit", () => {
    const runs = [run({ id: 1, date: "2026-12-10" }), run({ id: 2, date: "2026-12-12", intervals: iv }), run({ id: 3, date: "2026-12-14", intervals: iv })];
    expect(historyRuns({ sport: "run", swimStyle: null }, runs).map((r) => r.id)).toEqual([2, 3]);
  });
  it("keine Steigerung und keine Orientierung", () => {
    const p = { ...plan, targetKind: "intervals", targetValue: 0, intervals: [{ km: 0.8, seconds: null }] } as RunPlan;
    expect(nextTarget(p, { km: 5, seconds: 1500, date: "2026-12-14" }, "in")).toBeNull();
    expect(guidance(p, run({}))).toBeNull();
  });
  it("Art mit Ziel Intervalle zeigt Intervalle, auch wenn die jüngste Einheit am Stück war", () => {
    const runs = [run({ id: 1, date: "2026-12-10", intervals: iv }), run({ id: 2, date: "2026-12-12" })];
    expect(historyRuns({ sport: "run", swimStyle: null, targetKind: "intervals" }, runs).map((r) => r.id)).toEqual([1]);
    expect(historyRuns({ sport: "run", swimStyle: null, targetKind: "intervals" }, [run({ id: 2 })]).map((r) => r.id)).toEqual([2]);
  });
  it("kein Hinweis auf eine Steigerung aus dem früheren Ziel", () => {
    expect(raisedHint({ ...plan, targetKind: "intervals", targetValue: 0, previousTarget: 2700, lastIncreaseOn: "2026-12-21" }, [])).toBeNull();
  });
  it("anderes Ziel oder andere Sportart vergisst die letzte Steigerung", () => {
    const forget = { lastIncreaseOn: null, previousTarget: null };
    expect(progressionReset(plan, { targetKind: "distance", sport: "run" })).toEqual(forget);
    expect(progressionReset(plan, { targetKind: "duration", sport: "swim" })).toEqual(forget);
    expect(progressionReset(plan, { targetKind: "duration", sport: "run" })).toEqual({});
  });
});

describe("sportHistory", () => {
  const iv = [{ km: 0.8, seconds: 200 }];
  const ids = (g: Run[][]) => g.map((l) => l.map((r) => r.id));
  it("alle Einheiten der Sportart, mit und ohne Art, älteste zuerst", () => {
    const runs = [run({ id: 1, date: "2026-12-16", runPlanId: undefined }), run({ id: 2, date: "2026-12-10", runPlanId: 7 }), run({ id: 3, sport: "bike_indoor" })];
    expect(ids(sportHistory("run", runs))).toEqual([[2, 1]]);
  });
  it("Intervalle und Schwimmstile getrennt, die zuletzt gemachte Form zuerst", () => {
    const runs = [run({ id: 1, date: "2026-12-01" }), run({ id: 2, date: "2026-12-02", intervals: iv }), run({ id: 3, date: "2026-12-03" }), run({ id: 4, date: "2026-12-04", intervals: iv })];
    expect(ids(sportHistory("run", runs))).toEqual([[2, 4], [1, 3]]);
    const swims = (["freestyle", "breaststroke", "freestyle", "breaststroke"] as const).map((swimStyle, i) => run({ id: i + 1, sport: "swim", swimStyle, date: `2026-12-0${i + 1}` }));
    expect(ids(sportHistory("swim", swims))).toEqual([[2, 4], [1, 3]]);
  });
  it("eine Kurve braucht zwei Einheiten mit Tempo", () => {
    expect(sportHistory("run", [run({ id: 1 }), run({ id: 2, seconds: 0 })])).toEqual([]);
  });
});

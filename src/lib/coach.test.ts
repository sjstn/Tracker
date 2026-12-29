import { describe, expect, it } from "vitest";
import { boundsFromMax } from "./hrZones";
import type { Exercise, LoggedSet, PlanDay, Run, RunPlan, TrainingRef, WorkoutSession } from "../db/types";
import {
  actualWeek, coachHints, coachTargets, dismissHint, emptyTotals, enduranceLoad, FOCUS_TARGETS, planInput, planSeconds, pruneDismissed, refTotals, runIntensity,
  status, visibleHints, weekInput, type CoachSnapshot, type Hint, type WeekInput, type WeekTotals,
} from "./coach";

const MON = "2026-12-14"; // Montag
const T = FOCUS_TARGETS.hybrid;

const exercises: Exercise[] = [
  { id: 1, name: "Bankdrücken", muscleGroup: "Brust", custom: false },
  { id: 2, name: "Rudern", muscleGroup: "Rücken", custom: false },
  { id: 3, name: "Kniebeuge", muscleGroup: "Beine", custom: false },
  { id: 4, name: "Eigene", muscleGroup: "Unbekannt", custom: true },
];
const plan = (o: Partial<RunPlan>): RunPlan => ({
  id: 1, name: "Z2", order: 0, sport: "run", swimStyle: null, targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null,
  hrZone: 2, incrementType: null, incrementValue: null, targetCap: null, lastIncreaseOn: null, ...o,
});
const run = (o: Partial<Run>): Run => ({
  id: 1, date: MON, km: 5, seconds: 1800, note: null, sport: "run", avgHr: null, swimStyle: null, poolLength: null, laps: null,
  hrZone: null, hrZoneMin: null, hrZoneMax: null, ...o,
});
const set = (exerciseId: number, day: string, o: Partial<LoggedSet> = {}): LoggedSet => ({
  loggedExerciseId: 1, workoutSessionId: 1, exerciseId, performedAt: `${day}T10:00:00.000Z`, slotNumber: 1, weight: 50, reps: 8, isWarmup: false, completed: true, ...o,
});
const session = (day: string): WorkoutSession => ({ routineId: 1, routineName: "Push", performedAt: `${day}T10:00:00.000Z`, notes: null, durationSeconds: null });
const empty: TrainingRef[][] = [[], [], [], [], [], [], []];

const snap = (o: Partial<CoachSnapshot> = {}): CoachSnapshot => ({
  zones: boundsFromMax(190), exercises,
  routines: [{ id: 1, name: "Push", order: 0 }],
  routineExercises: [{ id: 10, routineId: 1, exerciseId: 1, order: 0 }, { id: 11, routineId: 1, exerciseId: 3, order: 1 }],
  setTemplates: [
    { id: 1, routineExerciseId: 10, slotNumber: 1, type: "warmup" },
    { id: 2, routineExerciseId: 10, slotNumber: 2, type: "working" }, { id: 3, routineExerciseId: 10, slotNumber: 3, type: "working" },
    { id: 4, routineExerciseId: 11, slotNumber: 1, type: "working" },
  ],
  runPlans: [plan({})], sessions: [], sets: [], runs: [], planDays: [], template: empty, ...o,
});

const totals = (o: Partial<WeekTotals> & { setsOf?: Partial<WeekTotals["sets"]> }): WeekTotals => {
  const t = { ...emptyTotals(), ...o };
  t.sets = { ...emptyTotals().sets, ...o.setsOf };
  return t;
};
const input = (o: Partial<WeekInput>): WeekInput => ({
  mode: "week", actual: emptyTotals(), planned: emptyTotals(), restDays: 2, history: [],
  template: { totals: emptyTotals(), restDays: 2 }, ...o,
});
const keys = (h: Hint[]) => h.map((x) => x.key);
// Kraft im Rahmen, damit nur die getestete Regel anschlägt
const balanced = { strength: 3, setsOf: { Brust: 10, "Rücken": 13, Beine: 10, Schultern: 8, Arme: 6, Bauch: 5 }, enduranceSec: 150 * 60, easySec: 150 * 60 };

describe("coachTargets", () => {
  it("Fokus-Werte, eigene Werte gehen vor", () => {
    expect(coachTargets({ focus: "cardio", coachTargets: {} }).enduranceMin).toBe(240);
    expect(coachTargets({ focus: "gym", coachTargets: { enduranceMin: 150 } })).toEqual({ ...FOCUS_TARGETS.gym, enduranceMin: 150 });
  });
});

describe("runIntensity", () => {
  it("Intervalle hart, Puls unter Zone 3 locker, sonst gemerkte Zone, dann Zone der Art", () => {
    expect(runIntensity(run({ intervals: [{ km: 1, seconds: 240 }], avgHr: 120 }), boundsFromMax(190), [])).toBe("hard");
    expect(runIntensity(run({ avgHr: 132 }), boundsFromMax(190), [])).toBe("easy"); // Zone 3 ab 133
    expect(runIntensity(run({ avgHr: 133 }), boundsFromMax(190), [])).toBe("hard");
    expect(runIntensity(run({ avgHr: 150, hrZone: 2 }), null, [])).toBe("easy");
    expect(runIntensity(run({ runPlanId: 1 }), boundsFromMax(190), [plan({ hrZone: 4 })])).toBe("hard");
    expect(runIntensity(run({}), boundsFromMax(190), [])).toBe("unknown");
  });
});

describe("planSeconds", () => {
  it("Dauer-Ziel, Intervalle nach Zeit mit Pausen, sonst Median der letzten 5", () => {
    expect(planSeconds(plan({}), [])).toBe(2700);
    expect(planSeconds(plan({ targetKind: "intervals", intervals: [{ km: null, seconds: 240 }, { km: null, seconds: 240 }], pauseSeconds: 120 }), [])).toBe(600);
    const runs = [1200, 1800, 2400].map((s, i) => run({ id: i, runPlanId: 1, seconds: s, date: `2026-12-0${i + 1}` }));
    expect(planSeconds(plan({ targetKind: "distance", targetValue: 5 }), runs)).toBe(1800);
    expect(planSeconds(plan({ targetKind: "none" }), [])).toBeNull();
  });
});

describe("refTotals und actualWeek", () => {
  it("Kraftplan: Arbeitssätze je Gruppe, Aufwärmen zählt nicht", () => {
    const t = refTotals({ kind: "routine", id: 1 }, snap());
    expect(t.strength).toBe(1);
    expect(t.sets.Brust).toBe(2);
    expect(t.sets.Beine).toBe(1);
  });
  it("Ausdauer-Art ohne Dauer wird gezählt, aber nicht als Minuten", () => {
    expect(refTotals({ kind: "runPlan", id: 1 }, snap({ runPlans: [plan({ targetKind: "none" })] })).noDuration).toBe(1);
    expect(refTotals({ kind: "runPlan", id: 1 }, snap()).easySec).toBe(2700);
  });
  it("Eingetragenes der Woche: nur abgehakte Arbeitssätze, unbekannte Gruppen fallen weg", () => {
    const s = snap({
      sessions: [session("2026-12-15"), session("2026-12-21")],
      sets: [set(1, "2026-12-15"), set(1, "2026-12-15", { isWarmup: true }), set(1, "2026-12-15", { completed: false }), set(4, "2026-12-15"), set(1, "2026-12-21")],
      runs: [run({ date: "2026-12-16", avgHr: 120 }), run({ date: "2026-12-13" })],
    });
    const { totals: t, activeDays } = actualWeek(MON, s);
    expect(t.strength).toBe(1);
    expect(t.sets.Brust).toBe(1);
    expect(t.easySec).toBe(1800);
    expect([...activeDays].sort()).toEqual(["2026-12-15", "2026-12-16"]);
  });
});

describe("Zeit in Zonen aus der Uhr", () => {
  it("teilt die Einheit genau auf statt nach dem Durchschnittspuls", () => {
    const { totals: t } = actualWeek(MON, snap({ runs: [run({ date: "2026-12-15", seconds: 3600, avgHr: 120, zoneSeconds: [600, 2100, 600, 300, 0] })] }));
    expect(t.easySec).toBe(2700);
    expect(t.hardSec).toBe(900);
    expect(t.enduranceSec).toBe(3600);
    expect(t.bySport.run).toBe(3600);
  });
});

describe("weekInput", () => {
  it("offene Termine ab heute zählen als geplant, Vergangenes und Erledigtes nicht", () => {
    const item = (id: string, status: "planned" | "done" | "skipped"): PlanDay["items"][number] => ({ id, ref: { kind: "runPlan", id: 1 }, status, label: "Z2" });
    const planDays: PlanDay[] = [
      { date: "2026-12-15", seq: 1, items: [item("a", "planned")] }, // gestern, vergessen
      { date: "2026-12-16", seq: 2, items: [item("b", "planned"), item("c", "done")] },
      { date: "2026-12-18", seq: 4, items: [item("d", "skipped")] },
      { date: "2026-12-22", seq: 1, items: [item("e", "planned")] }, // nächste Woche
    ];
    const w = weekInput(MON, "2026-12-16", snap({ planDays, runs: [run({ date: "2026-12-14" })] }));
    expect(w.planned.enduranceSec).toBe(2700);
    expect(w.actual.enduranceSec).toBe(1800);
    expect(w.restDays).toBe(5); // Mo eingetragen, Mi geplant
    expect(w.history).toHaveLength(4);
  });
});

describe("coachHints", () => {
  it("ausgewogene Woche: keine Hinweise", () => {
    expect(coachHints(input({ actual: totals(balanced) }), T)).toEqual([]);
  });
  it("zu wenig nur, wenn auch das Geplante nicht reicht", () => {
    const actual = totals({ ...balanced, enduranceSec: 60 * 60, easySec: 60 * 60 });
    expect(keys(coachHints(input({ actual, planned: totals({ enduranceSec: 90 * 60 }) }), T))).toEqual([]);
    const h = coachHints(input({ actual, planned: totals({ enduranceSec: 30 * 60 }) }), T);
    expect(keys(h)).toEqual(["endurance-low"]);
    expect(h[0].text).toBe("Erst 60 von 150 min, geplant sind noch 30 min. Es fehlen 60 min.");
  });
  it("Sätze zu wenig mit Hinweis, dass nichts mehr geplant ist", () => {
    const h = coachHints(input({ actual: totals({ ...balanced, setsOf: { ...balanced.setsOf, Beine: 2 } }) }), T);
    expect(keys(h)).toEqual(["sets-low:Beine"]);
    expect(h[0].title).toBe("Beine kommen zu kurz");
    expect(h[0].text).toBe("Erst 2 von mindestens 8 Sätzen, diese Woche ist dafür nichts mehr geplant.");
  });
  it("gar kein Krafttraining: ein Hinweis statt einer pro Muskelgruppe", () => {
    expect(keys(coachHints(input({ actual: totals({ enduranceSec: 150 * 60, easySec: 150 * 60 }) }), T))).toEqual(["strength-low"]);
  });
  it("zu viel zählt erst, wenn es eingetragen ist", () => {
    const planned = totals({ setsOf: { Brust: 20 } });
    expect(keys(coachHints(input({ actual: totals(balanced), planned }), T))).not.toContain("sets-high:Brust");
    expect(keys(coachHints(input({ actual: totals({ ...balanced, setsOf: { ...balanced.setsOf, Brust: 18, "Rücken": 16 } }) }), T))).toContain("sets-high:Brust");
  });
  it("80/20 erst ab 90 min, über die Hochrechnung", () => {
    const hard = { ...balanced, enduranceSec: 80 * 60, easySec: 40 * 60, hardSec: 40 * 60 };
    expect(keys(coachHints(input({ actual: totals(hard), planned: totals({ enduranceSec: 70 * 60, easySec: 70 * 60 }) }), T))).toEqual(["hard-high"]);
    expect(keys(coachHints(input({ actual: totals(hard), planned: totals({ enduranceSec: 9 * 60, easySec: 9 * 60 }) }), { ...T, enduranceMin: 0 }))).toEqual([]);
  });
  it("Ruhetage und Gleichgewicht", () => {
    expect(keys(coachHints(input({ actual: totals(balanced), restDays: 0 }), T))).toEqual(["rest-low"]);
    const h = coachHints(input({ actual: totals({ ...balanced, setsOf: { ...balanced.setsOf, Brust: 12, Schultern: 8, "Rücken": 8 } }) }), T);
    expect(keys(h)).toEqual(["balance-pull"]);
    expect(h[0].text).toContain("(14 Sätze)");
  });
  it("zu schnell gesteigert gegenüber den letzten 4 Wochen", () => {
    const week = (min: number) => totals({ enduranceSec: min * 60, easySec: min * 60, strength: min ? 3 : 0 });
    const actual = totals({ ...balanced, enduranceSec: 200 * 60, easySec: 200 * 60 });
    expect(keys(coachHints(input({ actual, history: [week(120), week(120), week(120), week(120)] }), T))).toEqual(["ramp-endurance"]);
    // Nur eine Woche mit Einträgen: noch nicht bewertet
    expect(keys(coachHints(input({ actual, history: [week(0), week(0), week(0), week(480)] }), T))).toEqual([]);
  });
  it("Belastung schnell gesteigert: geht vor den Minuten, auch bei gleichen Minuten aber härter", () => {
    const week = (load: number) => totals({ enduranceSec: 150 * 60, easySec: 150 * 60, strength: 3, load });
    // Gleiche Minuten, aber viel in Zone 4: nur die Belastung schlägt an
    const harder = totals({ ...balanced, enduranceSec: 150 * 60, easySec: 120 * 60, hardSec: 30 * 60, load: 500 });
    const h = coachHints(input({ actual: harder, history: [week(330), week(330), week(330), week(330)] }), T);
    expect(keys(h)).toEqual(["ramp-load"]);
    expect(h[0].text).toBe("Belastung 500, im Schnitt der letzten 4 Wochen 330 (+52 %). Mehr als 30 % auf einmal erhöht das Verletzungsrisiko. Mach die nächsten Einheiten locker in Zone 2.");
    // Mehr Minuten und mehr Belastung: nur ein Hinweis
    const more = totals({ ...balanced, enduranceSec: 220 * 60, easySec: 220 * 60, load: 460 });
    expect(keys(coachHints(input({ actual: more, history: [week(300), week(300), week(300), week(300)] }), T))).toEqual(["ramp-load"]);
    // Zu wenig Grundlast: nicht bewertet
    expect(keys(coachHints(input({ actual: totals({ ...balanced, load: 200 }), history: [week(60), week(60), week(60), week(60)] }), T))).toEqual([]);
  });
  it("Belastung einer Einheit: Zonen-Sekunden, sonst Puls, Zone, Intervalle", () => {
    const base = { seconds: 3600, zoneSeconds: null, avgHr: null, hrZone: null, intervals: null, runPlanId: undefined };
    expect(enduranceLoad({ ...base, zoneSeconds: [600, 2400, 600, 0, 0] }, null, [])).toBe(10 + 80 + 30);
    expect(enduranceLoad({ ...base, avgHr: 150 }, [104, 124, 144, 165, 185, 208], [])).toBe(180);
    expect(enduranceLoad({ ...base, hrZone: 2 }, null, [])).toBe(120);
    expect(enduranceLoad({ ...base, intervals: [{ km: 1, seconds: 240 }] }, null, [])).toBe(240);
    expect(enduranceLoad(base, null, [])).toBe(120);
  });
  it("Plan-Check: Texte zur Musterwoche, zu viel ab Plan", () => {
    const planned = totals({ ...balanced, setsOf: { ...balanced.setsOf, Brust: 22, "Rücken": 16 } });
    const h = coachHints(input({ mode: "plan", planned, template: { totals: planned, restDays: 2 } }), T);
    expect(keys(h)).toEqual(["sets-high:Brust", "balance-pull"]);
    expect(h[0].text).toBe("Die Musterwoche hat 22 Sätze Brust, Richtwert bis 16. Mehr bringt kaum etwas, die Erholung leidet.");
    expect(h[0].planValue).toBe(22);
  });
  it("Rücken zu kurz: kein zusätzlicher Hinweis zum Gleichgewicht; große Gruppen vor Armen", () => {
    const h = coachHints(input({ actual: totals({ ...balanced, setsOf: { ...balanced.setsOf, "Rücken": 3, Arme: 0 } }) }), T);
    expect(keys(h)).toEqual(["sets-low:Rücken", "sets-low:Arme"]);
  });
  it("wichtigstes zuerst: zu viel vor zu wenig", () => {
    const h = coachHints(input({ actual: totals({ ...balanced, setsOf: { ...balanced.setsOf, Beine: 2 } }), restDays: 0 }), T);
    expect(keys(h)).toEqual(["rest-low", "sets-low:Beine"]);
  });
});

describe("planInput", () => {
  it("Musterwoche: Pläne doppelt gezählt, leere Tage sind Ruhetage", () => {
    const template: TrainingRef[][] = [[{ kind: "routine", id: 1 }], [{ kind: "runPlan", id: 1 }], [], [{ kind: "routine", id: 1 }], [], [], []];
    const p = planInput(snap({ template }));
    expect(p.planned.strength).toBe(2);
    expect(p.planned.sets.Brust).toBe(4);
    expect(p.planned.enduranceSec).toBe(2700);
    expect(p.restDays).toBe(4);
  });
});

describe("Wegtippen", () => {
  const hint: Hint = { key: "sets-low:Beine", tone: "under", weight: 50, title: "", text: "", planValue: 6 };
  it("diese Woche: nur im Wochen-Check dieser Woche", () => {
    const d = dismissHint([], hint, "week", MON);
    expect(visibleHints([hint], d, "week", MON)).toEqual([]);
    expect(visibleHints([hint], d, "week", "2026-12-21")).toEqual([hint]);
    expect(visibleHints([hint], d, "plan", MON)).toEqual([hint]);
  });
  it("für diesen Plan: überall, bis sich der Plan-Wert ändert", () => {
    const d = dismissHint([], hint, "plan", MON);
    expect(visibleHints([hint], d, "plan", MON)).toEqual([]);
    expect(visibleHints([hint], d, "week", "2027-01-04")).toEqual([]);
    expect(visibleHints([{ ...hint, planValue: 8 }], d, "plan", MON)).toHaveLength(1);
  });
  it("ersetzt alte Einträge derselben Regel, räumt alte Wochen auf", () => {
    const d = dismissHint(dismissHint([], hint, "plan", MON), { ...hint, planValue: 8 }, "plan", MON);
    expect(d).toEqual([{ key: "sets-low:Beine", planValue: 8 }]);
    expect(pruneDismissed([{ key: "x", week: "2026-10-05" }, { key: "y", week: MON }, { key: "z", planValue: 1 }], MON).map((x) => x.key)).toEqual(["y", "z"]);
  });
});

describe("status", () => {
  it("ok, auf Kurs, zu wenig, zu viel", () => {
    expect(status(10, 0, 8, 16)).toBe("ok");
    expect(status(4, 4, 8, 16)).toBe("onTrack");
    expect(status(4, 2, 8, 16)).toBe("low");
    expect(status(18, 0, 8, 16)).toBe("high");
    expect(status(200, 0, 150, null)).toBe("ok");
  });
});

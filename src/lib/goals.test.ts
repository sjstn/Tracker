import { describe, expect, it } from "vitest";
import type { Goal, LoggedSet, Run } from "../db/types";
import { evaluateGoal, goalStartValue, parseDuration, sortGoals, type GoalData } from "./goals";

const TODAY = "2026-12-23";
const goal = (o: Partial<Goal>): Goal => ({
  kind: "lift", exerciseId: 1, sport: null, km: null, seconds: null, weight: 100, reps: 1, startValue: null, createdOn: "2026-11-01", deadline: null, ...o,
});
const set = (day: string, weight: number, reps = 5, o: Partial<LoggedSet> = {}): LoggedSet => ({
  loggedExerciseId: 1, workoutSessionId: 1, exerciseId: 1, performedAt: `${day}T10:00:00.000Z`, slotNumber: 1, weight, reps, isWarmup: false, completed: true, ...o,
});
const run = (date: string, km: number, seconds: number, o: Partial<Run> = {}): Run => ({
  id: 1, date, km, seconds, note: null, sport: "run", avgHr: null, swimStyle: null, poolLength: null, laps: null, hrZone: null, hrZoneMin: null, hrZoneMax: null, ...o,
});
const data = (o: Partial<GoalData>): GoalData => ({ exercises: [{ id: 1, name: "Bankdrücken", muscleGroup: "Brust", custom: false }], sets: [], runs: [], bodyweight: [], ...o });

describe("parseDuration", () => {
  it("Minuten, mm:ss und h:mm:ss", () => {
    expect(parseDuration("25")).toBe(1500);
    expect(parseDuration("24:30")).toBe(1470);
    expect(parseDuration("1:45:00")).toBe(6300);
    expect(parseDuration("24:75")).toBeNaN();
    expect(parseDuration("")).toBeNaN();
  });
});

describe("Kraftziel", () => {
  it("Bestwert mit genug Wiederholungen, Aufwärmen zählt nicht, Tempo der letzten 4 Wochen", () => {
    const d = data({ sets: [set("2026-11-20", 85), set("2026-12-20", 90), set("2026-12-21", 120, 5, { isWarmup: true }), set("2026-12-22", 95, 0)] });
    const s = evaluateGoal(goal({ startValue: 80 }), d, TODAY);
    expect(s.title).toBe("Bankdrücken 100 kg");
    expect(s.current).toBe(90);
    expect(s.progress).toBeCloseTo(0.5);
    expect(s.hint).toBe("Noch 10 kg. Zuletzt +5 kg in 4 Wochen, bei dem Tempo etwa in 8 Wochen.");
  });
  it("Wiederholungen im Ziel: nur Sätze mit so vielen Wdh.", () => {
    const s = evaluateGoal(goal({ reps: 5 }), data({ sets: [set("2026-12-01", 100, 3), set("2026-12-02", 100, 5)] }), TODAY);
    expect(s.title).toBe("Bankdrücken 100 kg × 5");
    expect(s.reachedOn).toBe("2026-12-02");
    expect(s.hint).toBe("Geschafft am Mi., 2. Dez.");
  });
  it("ohne Daten und mit Zieldatum", () => {
    expect(evaluateGoal(goal({}), data({}), TODAY).hint).toBe("Noch kein Satz Bankdrücken mit mindestens 1 Wdh. eingetragen.");
    const s = evaluateGoal(goal({ deadline: "2027-01-06" }), data({ sets: [set("2026-11-01", 80), set("2026-12-20", 82)] }), TODAY);
    expect(s.hint).toContain("Bis ");
    expect(s.hint).toContain("bleiben 2 Wochen, es wird knapp.");
  });
});

describe("Zeitziel", () => {
  it("auf die Strecke hochgerechnet, Intervalle zählen nicht, kleiner ist besser", () => {
    const g = goal({ kind: "time", exerciseId: null, sport: "run", km: 5, seconds: 1500, weight: null, reps: null, startValue: 1700 });
    const d = data({ runs: [run("2026-11-20", 5, 1700), run("2026-12-20", 10, 3200), run("2026-12-21", 5, 1200, { intervals: [{ km: 5, seconds: 1200 }] }), run("2026-12-22", 3, 800)] });
    const s = evaluateGoal(g, d, TODAY);
    expect(s.current).toBe(1600);
    expect(s.currentText).toBe("26:40");
    expect(s.progress).toBeCloseTo(0.5);
    expect(s.hint).toBe("Noch 1:40 schneller. Zuletzt 1:40 schneller in 4 Wochen, bei dem Tempo etwa in 4 Wochen.");
    expect(evaluateGoal(g, data({ runs: [run("2026-12-22", 4.95, 1480)] }), TODAY).reachedOn).toBe("2026-12-22");
  });
  it("Bestzeit aus der Garmin-Datei geht vor dem Hochrechnen", () => {
    const g = goal({ kind: "time", exerciseId: null, sport: "run", km: 5, seconds: 1500, weight: null, reps: null, startValue: null });
    // 10 km in 53:20 wären hochgerechnet 26:40; der schnellste 5-km-Abschnitt war 24:50
    const d = data({ runs: [run("2026-12-20", 10, 3200, { bests: [{ km: 1, seconds: 280 }, { km: 5, seconds: 1490 }] })] });
    const s = evaluateGoal(g, d, TODAY);
    expect(s.current).toBe(1490);
    expect(s.reachedOn).toBe("2026-12-20");
  });
});

describe("Distanz und Körpergewicht", () => {
  it("längste Einheit am Stück mit Toleranz", () => {
    const g = goal({ kind: "distance", exerciseId: null, sport: "swim", km: 1.5, weight: null, reps: null });
    expect(evaluateGoal(g, data({ runs: [run("2026-12-20", 1.0, 1800, { sport: "swim" })] }), TODAY).currentText).toBe("1.000 m");
    expect(evaluateGoal(g, data({ runs: [run("2026-12-20", 1.48, 2400, { sport: "swim" })] }), TODAY).reachedOn).toBe("2026-12-20");
  });
  it("Abnehmen: letzter Eintrag zählt, erst ab dem Anlegen erreicht", () => {
    const bw = (day: string, weight: number) => ({ weight, recordedAt: `${day}T08:00:00.000Z` });
    const g = goal({ kind: "bodyweight", exerciseId: null, weight: 80, reps: null, startValue: 84, createdOn: "2026-12-01" });
    const s = evaluateGoal(g, data({ bodyweight: [bw("2026-10-01", 79), bw("2026-11-20", 84), bw("2026-12-22", 82)] }), TODAY);
    expect(s.reachedOn).toBeNull();
    expect(s.current).toBe(82);
    expect(s.progress).toBeCloseTo(0.5);
    expect(s.hint).toBe("Noch 2 kg. Zuletzt −2 kg in 4 Wochen, bei dem Tempo etwa in 4 Wochen.");
  });
  it("Startwert beim Anlegen", () => {
    expect(goalStartValue(goal({}), data({ sets: [set("2026-12-01", 80), set("2026-12-10", 85)] }), TODAY)).toBe(85);
  });
});

describe("sortGoals", () => {
  it("offene nach Fortschritt, erreichte neueste zuerst", () => {
    const x = (p: number, r: string | null) => ({ state: { progress: p, reachedOn: r } as never });
    const { open, done } = sortGoals([x(0.2, null), x(1, "2026-12-01"), x(0.8, null), x(1, "2026-12-10")]);
    expect(open.map((o) => (o.state as { progress: number }).progress)).toEqual([0.8, 0.2]);
    expect(done.map((o) => (o.state as { reachedOn: string }).reachedOn)).toEqual(["2026-12-10", "2026-12-01"]);
  });
});

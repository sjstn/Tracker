import { describe, expect, it } from "vitest";
import type { PlanDay, Run, WorkoutSession } from "../db/types";
import { activeDaysBetween, calendarWeeks, dayKinds, planRate, streaks, weekStreak } from "./calendar";
import { FOCUS_TARGETS, type CoachSnapshot } from "./coach";

const session = (day: string): WorkoutSession => ({ routineId: 1, routineName: "Push", performedAt: `${day}T10:00:00.000Z`, notes: null, durationSeconds: null });
const run = (date: string, seconds = 3600): Run => ({
  id: 1, date, km: 8, seconds, note: null, sport: "run", avgHr: null, swimStyle: null, poolLength: null, laps: null, hrZone: null, hrZoneMin: null, hrZoneMax: null,
});

describe("dayKinds", () => {
  it("Kraft, Ausdauer oder beides je Tag", () => {
    const k = dayKinds([session("2026-12-14"), session("2026-12-16")], [run("2026-12-15"), run("2026-12-16")]);
    expect(Object.fromEntries(k)).toEqual({ "2026-12-14": "gym", "2026-12-15": "run", "2026-12-16": "both" });
    expect(activeDaysBetween(k, "2026-12-15", "2026-12-31")).toBe(2);
  });
});

describe("calendarWeeks", () => {
  it("Montage bis zur aktuellen Woche, über den Jahreswechsel", () => {
    expect(calendarWeeks("2027-01-06", 3)).toEqual(["2026-12-21", "2026-12-28", "2027-01-04"]);
  });
});

describe("weekStreak", () => {
  it("laufende Woche bricht die Serie nicht, solange sie leer ist", () => {
    expect(weekStreak([true, true, false, true, true, false])).toEqual({ current: 2, best: 2 });
    expect(weekStreak([true, true, false, true, true, true])).toEqual({ current: 3, best: 3 });
    expect(weekStreak([true, true, true, false, false])).toEqual({ current: 0, best: 3 });
    expect(weekStreak([])).toEqual({ current: 0, best: 0 });
  });
});

describe("streaks", () => {
  const snap = (sessions: WorkoutSession[], runs: Run[]): CoachSnapshot => ({
    maxHr: null, exercises: [], routines: [], routineExercises: [], setTemplates: [], runPlans: [], sessions, sets: [], runs, planDays: [],
    template: [[], [], [], [], [], [], []],
  });
  it("aktive Wochen und Wochen im Ziel (150 min, 2× Kraft)", () => {
    const s = snap(
      [session("2026-11-30"), session("2026-12-02"), session("2026-12-07"), session("2026-12-09"), session("2026-12-14")],
      [run("2026-12-01", 9000), run("2026-12-08", 9000), run("2026-12-15", 3600)],
    );
    const r = streaks(s, FOCUS_TARGETS.hybrid, "2026-12-22"); // Woche ab 21.12. noch leer
    expect(r.active).toEqual({ current: 3, best: 3 });
    expect(r.onTarget).toEqual({ current: 0, best: 2 });
  });
  it("ohne Einträge", () => {
    expect(streaks(snap([], []), FOCUS_TARGETS.hybrid, "2026-12-22")).toEqual({ active: { current: 0, best: 0 }, onTarget: { current: 0, best: 0 } });
  });
});

describe("planRate", () => {
  it("bis gestern, alle Termine zählen", () => {
    const item = (id: string, status: "planned" | "done" | "skipped") => ({ id, ref: { kind: "routine" as const, id: 1 }, status, label: "" });
    const days: PlanDay[] = [
      { date: "2026-11-30", seq: 0, items: [item("x", "done")] },
      { date: "2026-12-01", seq: 0, items: [item("a", "done"), item("b", "skipped")] },
      { date: "2026-12-02", seq: 1, items: [item("c", "planned")] },
      { date: "2026-12-03", seq: 2, items: [item("d", "planned")] },
    ];
    expect(planRate(days, "2026-12-01", "2026-12-03")).toEqual({ done: 1, total: 3 });
  });
});

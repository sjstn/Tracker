import { describe, expect, it } from "vitest";
import type { Run } from "../db/types";
import { RUN_FIELD_DEFAULTS } from "../db/db";
import { inRange, plausibleRuns, segments, trendValues } from "./trend";

const run = (date: string, km: number, seconds: number, o: Partial<Run> = {}): Run => ({ ...RUN_FIELD_DEFAULTS, id: Math.random(), date, km, seconds, note: null, ...o } as Run);

describe("plausibleRuns", () => {
  it("Laufband mit fast keiner Distanz fällt raus, normale Läufe bleiben", () => {
    const runs = [run("2026-12-01", 5, 1800), run("2026-12-03", 6, 2200), run("2026-12-05", 0.2, 2980)];
    const { kept, dropped } = plausibleRuns("run", runs);
    expect(kept).toHaveLength(2);
    expect(dropped.map((r) => r.km)).toEqual([0.2]);
  });
  it("ab fünf Einheiten auch Ausreißer gegenüber dem Üblichen", () => {
    const runs = [...[360, 370, 380, 365, 375].map((p, i) => run(`2026-12-0${i + 1}`, 5, p * 5)), run("2026-12-09", 5, 5 * 800)];
    expect(plausibleRuns("run", runs).dropped).toHaveLength(1);
    // Rad: km/h-Grenzen, Schwimmen pro 100 m
    expect(plausibleRuns("bike_indoor", [run("2026-12-01", 0, 1800), run("2026-12-02", 15, 1800)]).kept).toHaveLength(1);
    expect(plausibleRuns("swim", [run("2026-12-01", 1, 1500), run("2026-12-02", 1, 200)]).kept).toHaveLength(1);
  });
});

describe("Zeitraum, Trend, Lücken", () => {
  it("Zeitraum bis heute", () => {
    const xs = [{ date: "2026-01-10" }, { date: "2026-09-20" }, { date: "2026-12-20" }];
    expect(inRange(xs, "3m", "2026-12-23")).toEqual([{ date: "2026-12-20" }]);
    expect(inRange(xs, "1y", "2026-12-23")).toHaveLength(3);
    expect(inRange(xs, "all", "2026-12-23")).toHaveLength(3);
  });
  it("Trend: Mittel der letzten 4 Wochen, ohne Wert bleibt leer", () => {
    const t = trendValues([{ date: "2026-11-01", value: 10 }, { date: "2026-11-10", value: 20 }, { date: "2026-11-12", value: null }, { date: "2026-12-20", value: 40 }]);
    expect(t).toEqual([10, 15, null, 40]);
  });
  it("lange Pausen trennen die Linie", () => {
    expect(segments(["2026-10-01", "2026-10-05", "2026-12-01", "2026-12-03"])).toEqual([[0, 1], [2, 3]]);
    expect(segments(["2026-10-01"])).toEqual([[0, 0]]);
    expect(segments([])).toEqual([]);
  });
});

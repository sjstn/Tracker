import { describe, expect, it } from "vitest";
import { filterHistory, historyFilters, splitExercises, shownSport } from "./progress";

const gym = { kind: "gym" as const }, run = { kind: "run" as const, sport: "run" as const }, swim = { kind: "run" as const, sport: "swim" as const };
const skipped = { kind: "skipped" as const };

describe("Filter der Einheiten", () => {
  it("bietet nur an, was es gibt, in fester Reihenfolge", () => {
    expect(historyFilters([swim, run, gym, skipped])).toEqual([["", "Alle"], ["gym", "Kraft"], ["run", "Laufen"], ["swim", "Schwimmen"]]);
  });
  it("ohne Auswahl kein Filter", () => {
    expect(historyFilters([gym, gym, skipped])).toEqual([]);
    expect(historyFilters([])).toEqual([]);
  });
  it("filtert; Ausgelassenes nur unter Alle", () => {
    const all = [gym, run, swim, skipped];
    expect(filterHistory(all, "")).toEqual(all);
    expect(filterHistory(all, "gym")).toEqual([gym]);
    expect(filterHistory(all, "swim")).toEqual([swim]);
  });
  it("ein Filter ohne Treffer zeigt alles, z. B. nachdem die letzte Einheit gelöscht wurde", () => {
    expect(filterHistory([gym, run], "swim")).toEqual([gym, run]);
    expect(filterHistory([gym, run], "quatsch")).toEqual([gym, run]);
  });
});

describe("Übungen aufteilen", () => {
  const ex = (id: number, name: string) => ({ id, name });
  it("trainierte zuerst, zuletzt trainierte oben; der Rest nach Namen", () => {
    const last = new Map([[1, "2026-12-01"], [2, "2026-12-20"]]);
    const r = splitExercises([ex(4, "Zug"), ex(1, "Alt"), ex(3, "Ärmel"), ex(2, "Neu")], last);
    expect(r.trained.map((e) => e.id)).toEqual([2, 1]);
    expect(r.rest.map((e) => e.id)).toEqual([3, 4]);
  });
  it("gleicher Tag nach Namen", () => {
    const last = new Map([[1, "2026-12-01"], [2, "2026-12-01"]]);
    expect(splitExercises([ex(1, "B"), ex(2, "A")], last).trained.map((e) => e.id)).toEqual([2, 1]);
  });
});

describe("shownSport", () => {
  const r = (sport: "run" | "swim") => ({ kind: "run", sport }) as const;
  it("nur wenn genau eine Sportart zu sehen ist; Ausgelassenes zählt nicht", () => {
    expect(shownSport([r("run"), { kind: "skipped" }, r("run")])).toBe("run");
    expect(shownSport([r("run"), r("swim")])).toBeNull();
    expect(shownSport([r("run"), { kind: "gym" }])).toBeNull();
    expect(shownSport([])).toBeNull();
  });
});

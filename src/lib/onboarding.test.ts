import { describe, expect, it } from "vitest";
import { presetsFor, refKindsFor, setupSteps, tourCardIds } from "./onboarding";
import { defaultRunForm } from "./presets";

describe("Einstieg nach Fokus", () => {
  it("Schritte je Fokus", () => {
    expect(setupSteps("gym")).toEqual(["welcome", "focus", "about", "rules", "preset", "week", "done"]);
    expect(setupSteps("cardio")).toEqual(["welcome", "focus", "about", "preset", "week", "runs", "done"]);
    expect(setupSteps("hybrid")).toEqual(["welcome", "focus", "about", "rules", "preset", "week", "runs", "done"]);
  });
  it("Vorlagen je Fokus, Leer immer zuletzt", () => {
    expect(presetsFor("gym").map((p) => p.id)).toEqual(["ppl", "fullbody3", "empty"]);
    expect(presetsFor("cardio").map((p) => p.id)).toEqual(["running", "runbike", "empty"]);
    expect(presetsFor("hybrid").map((p) => p.id)).toEqual(["hybrid", "fullbody", "empty"]);
    expect(presetsFor("gym").every((p) => p.week.flat().every((r) => r.kind === "routine"))).toBe(true);
    expect(presetsFor("cardio").every((p) => p.week.flat().every((r) => r.kind === "runPlan"))).toBe(true);
  });
  it("Trainingsarten in der Woche und Karten der Einführung", () => {
    expect(refKindsFor("gym")).toEqual(["routine"]);
    expect(refKindsFor("cardio")).toEqual(["runPlan"]);
    expect(refKindsFor("hybrid")).toEqual(["routine", "runPlan"]);
    expect(tourCardIds("gym")).toEqual(["plan", "exercises", "order", "week"]);
    expect(tourCardIds("cardio")).toEqual(["endurance", "log", "zones", "week"]);
    expect(tourCardIds("hybrid")).toEqual(["plan", "exercises", "endurance", "order", "week"]);
  });
  it("Vorlagen-Arten mit Sportart und Zone", () => {
    expect(defaultRunForm("Rad Zone 2")).toMatchObject({ sport: "bike_indoor", targetKind: "duration", target: "45", hrZone: "2", paceFrom: "" });
    expect(defaultRunForm("Zone 2")).toMatchObject({ sport: "run", hrZone: "2" });
  });
});

import { describe, expect, it } from "vitest";
import WINTERPLAN from "../../docs/plaene/winterplan.json?raw";
import {
  canCreateExercise, copyName, initialExerciseChoices, matchExercise, parsePlanFile, resolveNames, routineExerciseFields,
  runPlanFields, setTemplateRows, usedExercises, type PlanFile,
} from "./planImport";


const base = () => JSON.parse(WINTERPLAN);
const errorsOf = (obj: unknown) => {
  const r = parsePlanFile(JSON.stringify(obj));
  return r.ok ? [] : r.errors;
};
const plan = (): PlanFile => { const r = parsePlanFile(WINTERPLAN); if (!r.ok) throw new Error(r.errors.join("\n")); return r.plan; };

describe("Plan-Datei lesen", () => {
  it("liest die Beispieldatei vollständig", () => {
    const p = plan();
    expect(p.name).toBe("Winterplan Muskelaufbau + Zone 2");
    expect(p.notes).toHaveLength(5);
    expect(p.exercises).toHaveLength(21);
    expect(p.routines.map((r) => r.name)).toEqual(["Pull + Beine", "Push", "Legs", "Upper Brust + Arme"]);
    expect(p.routines[1].exercises[0]).toEqual({ exercise: 7, warmupSets: 1, sets: 3, reps: [5, 8], incrementKg: 2.5 });
    expect(p.runPlans[2]).toEqual({ name: "Z2 kurz", sport: "run", targetMinutes: 25, hrZone: 2, incrementMinutes: 2, capMinutes: 40 });
    expect(p.week!.shiftMode).toBe("fixedWeek");
    expect(p.week!.days[1]).toEqual([{ kind: "runPlan", name: "Z2 kurz" }, { kind: "routine", name: "Push" }]);
    expect(p.week!.days[6]).toEqual([]);
  });

  it("erkennt eine Sicherung und verweist auf „Sicherung laden“", () => {
    const r = parsePlanFile(JSON.stringify({ app: "tracker", version: 1, data: {} }));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors[0]).toMatch(/Sicherung laden/);
  });

  it("lehnt kaputtes JSON, falsches Format und unbekannte Version ab", () => {
    expect(errorsOf("x")[0]).toMatch(/JSON-Objekt/);
    expect((parsePlanFile("{ kaputt") as { errors: string[] }).errors[0]).toMatch(/kein gültiges JSON/);
    expect(errorsOf({ ...base(), format: "anders" })[0]).toMatch(/format/);
    expect(errorsOf({ ...base(), version: 2 })[0]).toMatch(/Version 2/);
  });

  it("meldet Fehler mit Fundstelle", () => {
    const f = base();
    delete f.routines[1].exercises[2].reps;
    f.routines[0].exercises[0].reps = [10, 6];
    f.routines[2].exercises[0].sets = 0;
    f.exercises[0].muscleGroup = "Nacken";
    f.runPlans[0].capMinutes = 30;
    const errors = errorsOf(f);
    expect(errors).toContain("Push, Butterfly: Wiederholungen fehlen.");
    expect(errors.some((e) => e.startsWith("Pull + Beine, Klimmzug: Wiederholungen 10 bis 6"))).toBe(true);
    expect(errors.some((e) => e.startsWith("Legs, Hack Squat: Sätze"))).toBe(true);
    expect(errors.some((e) => e.startsWith("Übung „Klimmzug“: Muskelgruppe „Nacken“"))).toBe(true);
    expect(errors.some((e) => e.startsWith("Zone 2: Obergrenze 30 min"))).toBe(true);
  });

  it("verlangt genau 7 Tage und vorhandene Verweise in der Woche", () => {
    const f = base();
    f.week.days.pop();
    expect(errorsOf(f)[0]).toMatch(/genau 7 Tage.*gefunden: 6/);
    const g = base();
    g.week.days[3] = [{ routine: "Beine" }];
    expect(errorsOf(g)).toEqual(["Woche, Donnerstag: Training „Beine“ steht nicht in der Datei."]);
    const h = base();
    h.week.days[0] = [{ routine: "Push", runPlan: "Zone 2" }];
    expect(errorsOf(h)[0]).toMatch(/Woche, Montag, Eintrag 1/);
  });

  it("lehnt doppelte Namen innerhalb der Datei ab", () => {
    const f = base();
    f.routines.push({ ...f.routines[0], name: " push " });
    f.runPlans.push({ ...f.runPlans[0] });
    f.exercises.push({ name: "Klimmzüge", muscleGroup: "Rücken" });
    const errors = errorsOf(f);
    expect(errors).toContain("Training „push“ kommt mehrfach vor.");
    expect(errors).toContain("Ausdauer-Art „Zone 2“ kommt mehrfach vor.");
    expect(errors.some((e) => e.includes("„Klimmzüge“ kommt in der Datei schon bei „Klimmzug“ vor"))).toBe(true);
  });

  it("Steigerung und Obergrenze nur zusammen, Übung muss in der Liste stehen", () => {
    const f = base();
    delete f.runPlans[1].capMinutes;
    f.routines[3].exercises[0].exercise = "Unbekannt";
    const errors = errorsOf(f);
    expect(errors.some((e) => e.startsWith("Z2 lang: Steigerung und Obergrenze"))).toBe(true);
    expect(errors).toContain("Upper Brust + Arme, Unbekannt: Übung steht nicht in der Liste \"exercises\".");
  });

  it("Woche ist optional, Übungen über Alias im Training erlaubt", () => {
    const f = base();
    delete f.week;
    f.routines[0].exercises[0].exercise = "klimmzüge ";
    const r = parsePlanFile(JSON.stringify(f));
    expect(r.ok && r.plan.week).toBeNull();
    expect(r.ok && r.plan.routines[0].exercises[0].exercise).toBe(0);
  });
});

describe("Zuordnen und Umrechnen", () => {
  const existing = [{ id: 1, name: "Klimmzug" }, { id: 2, name: " hammer curl" }, { id: 3, name: "Hintere Schulter am Kabel" }, { id: 4, name: "Reverse Flys" }];

  it("Treffer zuerst über den Namen, dann über die Aliase in Reihenfolge", () => {
    const p = plan();
    expect(matchExercise(p.exercises[0], existing)).toEqual({ id: 1, via: null });
    expect(matchExercise(p.exercises[4], existing)).toEqual({ id: 2, via: "Hammer Curl" });
    // „Reverse Flys“ steht vor „Hintere Schulter am Kabel“
    expect(matchExercise(p.exercises[2], existing)).toEqual({ id: 4, via: "Reverse Flys" });
    expect(matchExercise(p.exercises[5], existing)).toBeNull();
    const choices = initialExerciseChoices(p, existing);
    expect(choices[0]).toEqual({ kind: "existing", id: 1 });
    expect(choices[5]).toEqual({ kind: "new" });
  });

  it("neu anlegen nur ohne gleichnamige Übung", () => {
    const p = plan();
    expect(canCreateExercise(p.exercises[0], existing)).toBe(false);
    expect(canCreateExercise(p.exercises[4], existing)).toBe(true);
  });

  it("nur benutzte Übungen werden zugeordnet", () => {
    const p = plan();
    expect(usedExercises(p)).toHaveLength(21);
    p.routines = p.routines.slice(0, 1);
    expect(usedExercises(p)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("Kopie bekommt einen freien Namen", () => {
    expect(copyName("Push", ["Push", "push (2)"])).toBe("Push (3)");
    const rows = [{ id: 7, name: "Push", order: 0 }, { id: 8, name: "Legs", order: 1 }];
    expect(resolveNames(["Push", "Legs", "Neu"], ["copy", "replace", "copy"], rows))
      .toEqual([{ name: "Push (2)", replaceId: null }, { name: "Legs", replaceId: 8 }, { name: "Neu", replaceId: null }]);
    // Standard ist Kopie
    expect(resolveNames(["Push"], [], rows)).toEqual([{ name: "Push (2)", replaceId: null }]);
  });

  it("Sätze, Bereich und Minuten werden richtig umgerechnet", () => {
    expect(setTemplateRows({ warmupSets: 1, sets: 3 })).toEqual([
      { slotNumber: 1, type: "warmup" }, { slotNumber: 2, type: "working" }, { slotNumber: 3, type: "working" }, { slotNumber: 4, type: "working" },
    ]);
    expect(routineExerciseFields({ exercise: 0, warmupSets: 0, sets: 2, reps: [10, 15], incrementKg: 1 }))
      .toEqual({ repTargetMin: 10, repTargetMax: 15, incrementType: "fixed", incrementValue: 1 });
    expect(runPlanFields(plan().runPlans[0])).toMatchObject({ targetKind: "duration", targetValue: 2700, incrementType: "fixed", incrementValue: 60, targetCap: 3000, hrZone: 2 });
  });
});

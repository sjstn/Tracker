import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { AppDB, getSettings, RUN_PLAN_FIELD_DEFAULTS } from "./db";
import { applyPlanImport, PlanImportError, type PlanImportChoices } from "./planImport";
import { saveWeekSetup } from "./schedule";
import { addDays } from "../lib/days";
import { initialExerciseChoices, parsePlanFile, type PlanFile } from "../lib/planImport";
import WINTERPLAN from "../../docs/plaene/winterplan.json?raw";

const TODAY = "2027-01-04"; // Montag

async function freshDb() { const d = new AppDB("planimport-" + Math.random()); await d.open(); return d; }
function plan(mod?: (f: Record<string, any>) => void): PlanFile {
  const f = JSON.parse(WINTERPLAN);
  mod?.(f);
  const r = parsePlanFile(JSON.stringify(f));
  if (!r.ok) throw new Error(r.errors.join("\n"));
  return r.plan;
}
async function choicesFor(db: AppDB, p: PlanFile, patch: Partial<PlanImportChoices> = {}): Promise<PlanImportChoices> {
  return { exercises: initialExerciseChoices(p, await db.exercises.toArray()), routines: [], runPlans: [], week: false, ...patch };
}
async function routineDetail(db: AppDB, id: number) {
  const res = (await db.routineExercises.where("routineId").equals(id).toArray()).sort((a, b) => a.order - b.order);
  return Promise.all(res.map(async (re) => ({
    name: (await db.exercises.get(re.exerciseId))!.name, re,
    tpls: (await db.setTemplates.where("routineExerciseId").equals(re.id!).toArray()).sort((a, b) => a.slotNumber - b.slotNumber),
  })));
}
async function snapshot(db: AppDB) {
  return Promise.all(["sessions", "loggedExercises", "loggedSets", "runs", "bodyweight", "goals"].map((t) => db.table(t).toArray()));
}
async function everything(db: AppDB) {
  const out: Record<string, unknown[]> = {};
  for (const t of db.tables) out[t.name] = await t.toArray();
  return out;
}

describe("Plan importieren", () => {
  it("importiert die Beispieldatei in eine frische Datenbank", async () => {
    const db = await freshDb();
    const exercisesBefore = await db.exercises.count();
    const p = plan();
    const res = await applyPlanImport(p, await choicesFor(db, p, { week: true }), TODAY, db);
    // Die Bibliothek hat 16 der 21 Übungen
    const created = (await db.exercises.toArray()).filter((e) => e.custom);
    expect(created.map((e) => e.name).sort()).toEqual(["Bayesian Curl", "Butterfly", "Hack Squat", "Latzug (eng)", "Schrägbankdrücken (Maschine)"]);
    expect(created.find((e) => e.name === "Butterfly")!.muscleGroup).toBe("Brust");
    expect(await db.exercises.count()).toBe(exercisesBefore + 5);
    expect(res).toEqual({ routines: 4, runPlans: 3, exercises: 5, replaced: 0 });

    const routines = await db.routines.orderBy("order").toArray();
    expect(routines.map((r) => r.name)).toEqual(["Pull + Beine", "Push", "Legs", "Upper Brust + Arme"]);
    const push = await routineDetail(db, routines[1].id!);
    expect(push.map((x) => x.name)).toEqual(["Bankdrücken (Langhantel)", "Schrägbankdrücken (Maschine)", "Butterfly", "Seitheben", "Trizepsstrecken über Kopf", "Trizepsdrücken am Kabel"]);
    expect(push[0].re).toMatchObject({ order: 0, repTargetMin: 5, repTargetMax: 8, incrementType: "fixed", incrementValue: 2.5 });
    expect(push[0].tpls.map((t) => [t.slotNumber, t.type])).toEqual([[1, "warmup"], [2, "working"], [3, "working"], [4, "working"]]);
    // Keine Satz-Überschreibungen
    expect(push[0].tpls.every((t) => t.repTargetMin === undefined && t.incrementValue === undefined)).toBe(true);
    expect(push[4].tpls.map((t) => t.type)).toEqual(["working", "working", "working"]);

    const runPlans = await db.runPlans.orderBy("order").toArray();
    expect(runPlans.map((r) => r.name)).toEqual(["Zone 2", "Z2 lang", "Z2 kurz"]);
    expect(runPlans[1]).toMatchObject({ sport: "run", targetKind: "duration", targetValue: 3600, hrZone: 2, incrementType: "fixed", incrementValue: 120, targetCap: 4800, paceMin: null, lastIncreaseOn: null });

    const s = await getSettings(db);
    expect(s.shiftMode).toBe("fixedWeek");
    expect(s.weekTemplate[1]).toEqual([{ kind: "runPlan", id: runPlans[2].id }, { kind: "routine", id: routines[1].id }]);
    expect(s.weekTemplate[6]).toEqual([]);
    expect((await db.planDays.get(addDays(TODAY, 1)))!.items.map((i) => i.label)).toEqual(["Z2 kurz", "Push"]);
  });

  it("dieselbe Übung in mehreren Trainings wird nur einmal angelegt", async () => {
    const db = await freshDb();
    const p = plan();
    await applyPlanImport(p, await choicesFor(db, p), TODAY, db);
    const names = (await db.exercises.toArray()).map((e) => e.name);
    expect(names.filter((n) => n === "Butterfly")).toHaveLength(1);
    expect(new Set(names).size).toBe(names.length);
  });

  it("Alias-Treffer und manuelle Zuordnung, vorhandene Übungen bleiben unverändert", async () => {
    const db = await freshDb();
    const fly = (await db.exercises.add({ name: "Butterfly (Maschine)", muscleGroup: "Schultern", custom: true })) as number;
    const cable = (await db.exercises.where("name").equals("Cable Fly").first())!;
    const p = plan();
    const choices = await choicesFor(db, p);
    expect(choices.exercises[9]).toEqual({ kind: "existing", id: fly });
    // Bayesian Curl manuell auf Cable Fly (nur als Beispiel), Hack Squat auf die Beinpresse
    choices.exercises[20] = { kind: "existing", id: cable.id! };
    const press = (await db.exercises.where("name").equals("Beinpresse").first())!;
    choices.exercises[13] = { kind: "existing", id: press.id! };
    const before = await db.exercises.toArray();
    await applyPlanImport(p, choices, TODAY, db);
    const after = await db.exercises.toArray();
    // Alte Übungen unverändert (auch die per Alias getroffene mit anderer Muskelgruppe)
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length).map((e) => e.name).sort()).toEqual(["Latzug (eng)", "Schrägbankdrücken (Maschine)"]);
    const upper = (await db.routines.where("order").equals(3).first())!;
    const detail = await routineDetail(db, upper.id!);
    expect(detail.map((x) => x.name)).toEqual(["Schrägbankdrücken (Kurzhantel)", "Latzug (eng)", "Butterfly (Maschine)", "Seitheben", "Cable Fly", "Trizepsstrecken über Kopf"]);
  });

  it("Ersetzen behält die IDs, Kopie bekommt einen neuen Namen", async () => {
    const db = await freshDb();
    const pushId = (await db.routines.add({ name: "push", order: 0 })) as number;
    const legsId = (await db.routines.add({ name: "Legs", order: 1 })) as number;
    const bank = (await db.exercises.where("name").equals("Kniebeuge").first())!;
    const oldRe = (await db.routineExercises.add({ routineId: pushId, exerciseId: bank.id!, order: 0 })) as number;
    await db.setTemplates.add({ routineExerciseId: oldRe, slotNumber: 1, type: "working" });
    const zoneId = (await db.runPlans.add({ ...RUN_PLAN_FIELD_DEFAULTS, name: "Zone 2", targetKind: "duration", targetValue: 2400, paceMin: null, paceMax: null, order: 0, lastIncreaseOn: "2026-12-20", previousTarget: 2340 })) as number;
    const z2lang = (await db.runPlans.add({ ...RUN_PLAN_FIELD_DEFAULTS, name: "Z2 lang", targetKind: "distance", targetValue: 10, paceMin: null, paceMax: null, order: 1, lastIncreaseOn: "2026-12-20", previousTarget: 9 })) as number;
    await saveWeekSetup({ weekTemplate: [[{ kind: "routine", id: pushId }], [], [], [], [], [], []] }, TODAY, db);

    const p = plan();
    // Reihenfolge der Datei: Pull + Beine, Push, Legs, Upper; Zone 2, Z2 lang, Z2 kurz
    const res = await applyPlanImport(p, await choicesFor(db, p, { routines: ["copy", "replace", "copy"], runPlans: ["replace", "replace"] }), TODAY, db);
    expect(res).toMatchObject({ routines: 3, runPlans: 1, replaced: 3 });

    const routines = await db.routines.orderBy("order").toArray();
    expect(routines.map((r) => [r.id, r.name])).toEqual([[pushId, "push"], [legsId, "Legs"], [expect.any(Number), "Pull + Beine"], [expect.any(Number), "Legs (2)"], [expect.any(Number), "Upper Brust + Arme"]]);
    const push = await routineDetail(db, pushId);
    expect(push.map((x) => x.name)[0]).toBe("Bankdrücken (Langhantel)");
    expect(await db.setTemplates.get(oldRe)).toBeUndefined();
    expect(await db.routineExercises.get(oldRe)).toBeUndefined();
    expect(await db.routineExercises.where("routineId").equals(legsId).count()).toBe(0);

    const zone = (await db.runPlans.get(zoneId))!;
    // Gleiches Ziel-Art: letzte Steigerung bleibt; Distanz → Dauer: zurückgesetzt
    expect(zone).toMatchObject({ name: "Zone 2", targetValue: 2700, order: 0, lastIncreaseOn: "2026-12-20", previousTarget: 2340 });
    expect((await db.runPlans.get(z2lang))!).toMatchObject({ targetKind: "duration", targetValue: 3600, lastIncreaseOn: null, previousTarget: null });
    expect(await db.runPlans.count()).toBe(3);
    // Woche nicht übernommen: unverändert
    expect((await getSettings(db)).weekTemplate[0]).toEqual([{ kind: "routine", id: pushId }]);
  });

  it("Woche verweist bei Kopien auf die neu gespeicherten Trainings", async () => {
    const db = await freshDb();
    const old = (await db.routines.add({ name: "Push", order: 0 })) as number;
    const p = plan();
    await applyPlanImport(p, await choicesFor(db, p, { week: true }), TODAY, db);
    const copy = ((await db.routines.toArray()).find((r) => r.name === "Push (2)"))!;
    const s = await getSettings(db);
    expect(s.weekTemplate[1][1]).toEqual({ kind: "routine", id: copy.id });
    expect(s.weekTemplate.flat().some((r) => r.kind === "routine" && r.id === old)).toBe(false);
  });

  it("Verlauf, Läufe, Gewicht und Ziele bleiben unverändert", async () => {
    const db = await freshDb();
    const pushId = (await db.routines.add({ name: "Push", order: 0 })) as number;
    const sid = (await db.sessions.add({ routineId: pushId, routineName: "Push", performedAt: "2026-12-01T10:00:00.000Z", notes: null, durationSeconds: 3000 })) as number;
    const le = (await db.loggedExercises.add({ workoutSessionId: sid, exerciseId: 1, routineExerciseId: 99, order: 0 })) as number;
    await db.loggedSets.add({ loggedExerciseId: le, workoutSessionId: sid, exerciseId: 1, performedAt: "2026-12-01T10:00:00.000Z", slotNumber: 2, weight: 80, reps: 6, isWarmup: false, completed: true });
    await db.runs.add({ date: "2026-12-02", km: 8, seconds: 2700, note: null, sport: "run", avgHr: 140, swimStyle: null, poolLength: null, laps: null, hrZone: null, hrZoneMin: null, hrZoneMax: null });
    await db.bodyweight.add({ weight: 81, recordedAt: "2026-12-03T07:00:00.000Z" });
    await db.goals.add({ kind: "bodyweight", exerciseId: null, sport: null, km: null, seconds: null, weight: 78, reps: null, startValue: 81, createdOn: "2026-12-03", deadline: null });
    const before = await snapshot(db);
    const p = plan();
    await applyPlanImport(p, await choicesFor(db, p, { routines: ["copy", "replace"], week: true }), TODAY, db);
    expect(await snapshot(db)).toEqual(before);
  });

  it("Fehler mitten im Import hinterlässt keine Teildaten", async () => {
    const db = await freshDb();
    await db.routines.add({ name: "Push", order: 0 });
    const before = await everything(db);
    // Ausdauer-Arten kommen nach Übungen und Trainings: hier knallt es
    db.runPlans.hook("creating", () => { throw new Error("Speicher voll"); });
    const p = plan();
    await expect(applyPlanImport(p, await choicesFor(db, p, { routines: ["copy", "replace"], week: true }), TODAY, db)).rejects.toThrow("Speicher voll");
    expect(await everything(db)).toEqual(before);
  });

  it("Woche nur bei aktivem Schalter; erledigte Termine bleiben", async () => {
    const db = await freshDb();
    const oldId = (await db.routines.add({ name: "Alt", order: 0 })) as number;
    const day = [{ kind: "routine" as const, id: oldId }];
    await saveWeekSetup({ weekTemplate: [day, day, day, day, day, day, day], shiftMode: "continuous" }, TODAY, db);
    const todayDay = (await db.planDays.get(TODAY))!;
    todayDay.items = todayDay.items.map((i) => ({ ...i, status: "done" }));
    await db.planDays.put(todayDay);
    const doneId = todayDay.items[0].id;

    const p = plan();
    await applyPlanImport(p, await choicesFor(db, p), TODAY, db);
    let s = await getSettings(db);
    expect(s.weekTemplate[2]).toEqual(day);
    expect(s.shiftMode).toBe("continuous");
    expect((await db.planDays.get(addDays(TODAY, 1)))!.items.map((i) => i.label)).toEqual(["Alt"]);

    await applyPlanImport(p, await choicesFor(db, p, { routines: ["replace", "replace", "replace", "replace"], runPlans: ["replace", "replace", "replace"], week: true }), TODAY, db);
    s = await getSettings(db);
    expect(s.shiftMode).toBe("fixedWeek");
    const t = await db.planDays.get(TODAY);
    expect(t!.items).toEqual([{ ...todayDay.items[0], status: "done" }]);
    expect(t!.items[0].id).toBe(doneId);
    expect((await db.planDays.get(addDays(TODAY, 1)))!.items.map((i) => i.label)).toEqual(["Z2 kurz", "Push"]);
  });

  it("lehnt den Import bei laufendem Training ab", async () => {
    const db = await freshDb();
    await db.drafts.put({ key: "current", startedAt: new Date().toISOString(), routineId: null, routineName: null, notes: "", exercises: [], restEndsAt: null });
    const p = plan();
    const before = await everything(db);
    await expect(applyPlanImport(p, await choicesFor(db, p), TODAY, db)).rejects.toThrow(PlanImportError);
    await expect(applyPlanImport(p, await choicesFor(db, p), TODAY, db)).rejects.toThrow(/läuft ein Training/);
    expect(await everything(db)).toEqual(before);
  });

  it("lehnt veraltete Zuordnungen ab: neu anlegen trotz gleichnamiger Übung, gelöschte Übung", async () => {
    const db = await freshDb();
    const p = plan();
    const choices = await choicesFor(db, p);
    choices.exercises[0] = { kind: "new" };
    await expect(applyPlanImport(p, choices, TODAY, db)).rejects.toThrow(/Klimmzug: Diese Übung gibt es schon/);
    choices.exercises[0] = { kind: "existing", id: 99999 };
    await expect(applyPlanImport(p, choices, TODAY, db)).rejects.toThrow(/Klimmzug: Die gewählte Übung gibt es nicht mehr/);
    expect(await db.routines.count()).toBe(0);
  });

  it("nur Ausdauer-Arten ohne Woche", async () => {
    const db = await freshDb();
    const p = plan((f) => { delete f.routines; delete f.week; f.exercises = []; });
    expect(await applyPlanImport(p, await choicesFor(db, p, { week: true }), TODAY, db)).toEqual({ routines: 0, runPlans: 3, exercises: 0, replaced: 0 });
    expect((await getSettings(db)).weekTemplate.flat()).toEqual([]);
  });
});

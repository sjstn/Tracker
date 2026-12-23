import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { AppDB, EXERCISE_LIBRARY, RUN_FIELD_DEFAULTS, RUN_PLAN_FIELD_DEFAULTS, SCHEMA_V1 } from "./db";
import { deleteRoutine, exportBackup, finishWorkout, importBackup, lastSessionSets, lastWorkingSet, saveRun, startWorkout, deleteRun } from "./repo";

let db: AppDB;
beforeEach(async () => { db = new AppDB("test-" + Math.random()); await db.open(); });

async function routineWith(exerciseId: number) {
  const routineId = (await db.routines.add({ name: "Push", order: 0 })) as number;
  const reId = (await db.routineExercises.add({ routineId, exerciseId, order: 0 })) as number;
  await db.setTemplates.bulkAdd([
    { routineExerciseId: reId, slotNumber: 1, type: "warmup" },
    { routineExerciseId: reId, slotNumber: 2, type: "working" },
    { routineExerciseId: reId, slotNumber: 3, type: "working" },
  ]);
  return routineId;
}

describe("Datenbank", () => {
  it("legt Standard-Übungen und Einstellungen an", async () => {
    expect(await db.exercises.count()).toBe(EXERCISE_LIBRARY.length);
    expect(EXERCISE_LIBRARY.length).toBeGreaterThanOrEqual(40);
    expect((await db.settings.get("profile"))?.repTargetMin).toBe(5);
  });

  it("schlägt nach erreichtem Ziel mehr Gewicht vor, inkl. Aufwärmsatz", async () => {
    const bench = (await db.exercises.where("name").equals("Bankdrücken (Langhantel)").first())!;
    const routineId = await routineWith(bench.id!);

    const d1 = await startWorkout(routineId, db);
    expect(d1.exercises[0].sets.map((s) => s.isWarmup)).toEqual([true, false, false]);
    d1.exercises[0].sets.forEach((s) => { s.weight = s.isWarmup ? "40" : "80"; s.reps = s.isWarmup ? "5" : "8"; s.completed = true; });
    d1.exercises[0].sets[2].reps = "6";
    const sessionId = await finishWorkout(d1, db);
    expect(sessionId).not.toBeNull();
    expect(await db.drafts.get("current")).toBeUndefined();

    const d2 = await startWorkout(routineId, db);
    const [warm, s2, s3] = d2.exercises[0].sets;
    expect(s2).toMatchObject({ targetWeight: 82.5, targetReps: 5 }); // Slot 2 hatte 8 Wdh.
    expect(s3).toMatchObject({ targetWeight: 80, targetReps: 7 });   // Slot 3 hatte 6 Wdh.
    expect(warm.targetWeight).toBe(42.5);                            // 50 % von 82,5 → gerundet
  });

  it("Historie ist übungsweit, nicht an den Plan gebunden", async () => {
    const squat = (await db.exercises.where("name").equals("Kniebeuge").first())!;
    const r1 = await routineWith(squat.id!);
    const d = await startWorkout(r1, db);
    d.exercises[0].sets.forEach((s) => { s.weight = "100"; s.reps = "8"; s.completed = true; });
    await finishWorkout(d, db);
    await deleteRoutine(r1, db);
    expect((await lastWorkingSet(squat.id!, 2, db))?.weight).toBe(100);
    expect((await db.sessions.toArray())[0].routineId).toBeNull();
  });

  it("zeigt das letzte Training einer Übung Satz für Satz, mit Aufwärmsatz", async () => {
    const ex = 7;
    const set = (sid: number, at: string, slot: number, weight: number, reps: number, isWarmup = false) =>
      ({ loggedExerciseId: sid, workoutSessionId: sid, exerciseId: ex, performedAt: at, slotNumber: slot, weight, reps, isWarmup, completed: true });
    await db.loggedSets.bulkAdd([
      set(1, "2026-12-01T10:00:00.000Z", 1, 40, 5, true), set(1, "2026-12-01T10:00:00.000Z", 2, 80, 8),
      set(2, "2026-12-08T10:00:00.000Z", 3, 85, 6), set(2, "2026-12-08T10:00:00.000Z", 1, 42.5, 5, true), set(2, "2026-12-08T10:00:00.000Z", 2, 85, 7),
      { ...set(3, "2026-12-09T10:00:00.000Z", 2, 60, 10), exerciseId: 8 },
    ]);
    const last = await lastSessionSets(ex, db);
    expect(last?.performedAt).toBe("2026-12-08T10:00:00.000Z");
    expect(last?.sets.map((s) => [s.slotNumber, s.weight, s.reps, s.isWarmup])).toEqual([[1, 42.5, 5, true], [2, 85, 7, false], [3, 85, 6, false]]);
    expect(await lastSessionSets(99, db)).toBeNull();
  });

  it("speichert nur abgehakte Sätze und verwirft leere Trainings", async () => {
    const d = await startWorkout(null, db);
    expect(await finishWorkout(d, db)).toBeNull();
    expect(await db.sessions.count()).toBe(0);
  });

  it("Sicherung lässt sich exportieren und wieder einspielen", async () => {
    await db.runs.add({ ...RUN_FIELD_DEFAULTS, date: "2026-10-01", km: 5, seconds: 1500, note: null });
    await db.goals.add({ kind: "time", exerciseId: null, sport: "run", km: 5, seconds: 1500, weight: null, reps: null, startValue: null, createdOn: "2026-12-23", deadline: null });
    const json = await exportBackup(db);
    await db.runs.clear();
    await db.goals.clear();
    await importBackup(json, db);
    expect(await db.runs.count()).toBe(1);
    expect(await db.goals.count()).toBe(1);
    // Ältere Sicherung ohne Ziele: Ziele werden geleert, der Rest kommt rein
    const old = JSON.parse(json);
    delete old.data.goals;
    await importBackup(JSON.stringify(old), db);
    expect(await db.goals.count()).toBe(0);
    expect(await db.runs.count()).toBe(1);
    await expect(importBackup("{}", db)).rejects.toThrow();
  });

  it("Upgrade auf v3 ergänzt Sportart bei alten Läufen und Laufarten", async () => {
    const name = "mig-" + Math.random();
    const old = new Dexie(name);
    old.version(1).stores(SCHEMA_V1);
    old.version(2).stores({ runPlans: "++id, order", planDays: "date" });
    await old.open();
    await old.table("runs").add({ date: "2026-12-01", km: 5, seconds: 1800, note: null });
    await old.table("runPlans").add({ name: "Zone 2", targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null, order: 0 });
    old.close();
    const d = new AppDB(name); await d.open();
    expect(await d.runs.toArray()).toMatchObject([{ sport: "run", avgHr: null, hrZone: null, swimStyle: null }]);
    expect(await d.runPlans.toArray()).toMatchObject([{ sport: "run", hrZone: null, incrementType: null, targetCap: null, lastIncreaseOn: null }]);
  });

  it("Upgrade auf v4 ergänzt die Intervall-Felder, der Rest bleibt", async () => {
    const name = "mig4-" + Math.random();
    const old = new Dexie(name);
    old.version(1).stores(SCHEMA_V1);
    old.version(2).stores({ runPlans: "++id, order", planDays: "date" });
    old.version(3).stores({});
    await old.open();
    await old.table("runs").add({ date: "2026-12-01", km: 18, seconds: 2700, note: "x", sport: "bike_indoor", avgHr: 128 });
    await old.table("runPlans").add({ name: "Z2", targetKind: "duration", targetValue: 2700, sport: "bike_indoor", hrZone: 2, order: 0 });
    old.close();
    const d = new AppDB(name); await d.open();
    expect(await d.runs.toArray()).toMatchObject([{ km: 18, sport: "bike_indoor", avgHr: 128, note: "x", intervals: null, pauseSeconds: null }]);
    expect(await d.runPlans.toArray()).toMatchObject([{ sport: "bike_indoor", hrZone: 2, intervals: null, pauseSeconds: null }]);
  });

  it("Intervalle überstehen Sichern und Einspielen", async () => {
    const intervals = [{ km: 0.8, seconds: 200 }, { km: 0.8, seconds: 205 }];
    await saveRun({ ...RUN_FIELD_DEFAULTS, date: "2026-12-14", km: 1.6, seconds: 405, note: null, intervals, pauseSeconds: 120 }, undefined, db);
    await importBackup(await exportBackup(db), db);
    expect((await db.runs.toArray())[0]).toMatchObject({ intervals, pauseSeconds: 120 });
  });

  it("alte Sicherung ohne Sportart wird beim Einspielen ergänzt", async () => {
    const json = JSON.stringify({ app: "tracker", version: 1, data: { runs: [{ date: "2026-12-01", km: 5, seconds: 1800, note: null }], runPlans: [{ name: "Z2", targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null, order: 0 }] } });
    await importBackup(json, db);
    expect((await db.runs.toArray())[0]).toMatchObject({ sport: "run", swimStyle: null, avgHr: null });
    expect((await db.runPlans.toArray())[0]).toMatchObject({ sport: "run", hrZone: null });
  });

  describe("Ausdauer speichern", () => {
    const addPlan = () => db.runPlans.add({ ...RUN_PLAN_FIELD_DEFAULTS, name: "Z2", order: 0, targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null,
      hrZone: 2, incrementType: "fixed", incrementValue: 300, targetCap: 3600 }) as Promise<number>;
    const base = (pid: number) => ({ ...RUN_FIELD_DEFAULTS, date: "2026-12-14", km: 5.2, seconds: 2700, note: null, avgHr: 128, runPlanId: pid });

    it("neue Einheit speichert Zonen-Grenzen und steigert die Art einmal pro Woche", async () => {
      await db.settings.put({ ...(await db.settings.get("profile"))!, key: "profile", maxHr: 190 });
      const pid = await addPlan();
      const id = await saveRun(base(pid), undefined, db);
      expect(await db.runs.get(id)).toMatchObject({ hrZone: 2, hrZoneMin: 114, hrZoneMax: 133 });
      expect(await db.runPlans.get(pid)).toMatchObject({ targetValue: 3000, lastIncreaseOn: "2026-12-14" });
      await saveRun({ ...base(pid), date: "2026-12-16", seconds: 3000 }, undefined, db);
      expect((await db.runPlans.get(pid))!.targetValue).toBe(3000);
    });

    it("Puls über der Zone steigert nicht", async () => {
      await db.settings.put({ ...(await db.settings.get("profile"))!, key: "profile", maxHr: 190 });
      const pid = await addPlan();
      await saveRun({ ...base(pid), avgHr: 140 }, undefined, db);
      expect((await db.runPlans.get(pid))!.targetValue).toBe(2700);
    });

    it("Bearbeiten ändert weder Grenzen noch Ziel", async () => {
      await db.settings.put({ ...(await db.settings.get("profile"))!, key: "profile", maxHr: 190 });
      const pid = await addPlan();
      const id = await saveRun(base(pid), undefined, db);
      await db.settings.update("profile", { maxHr: 200 });
      const saved = (await db.runs.get(id))!;
      await saveRun({ ...saved, avgHr: 120, date: "2026-12-22" }, id, db);
      expect(await db.runs.get(id)).toMatchObject({ avgHr: 120, hrZoneMin: 114, hrZoneMax: 133 });
      expect((await db.runPlans.get(pid))!.targetValue).toBe(3000);
    });

    it("Löschen der Einheit, die gesteigert hat, nimmt die Steigerung zurück", async () => {
      const pid = await addPlan();
      const id = await saveRun(base(pid), undefined, db);
      expect((await db.runPlans.get(pid))!.targetValue).toBe(3000);
      await deleteRun(id, db);
      expect(await db.runPlans.get(pid)).toMatchObject({ targetValue: 2700, lastIncreaseOn: null, previousTarget: null });
    });

    it("Löschen einer anderen Einheit lässt das Ziel stehen", async () => {
      const pid = await addPlan();
      const old = await saveRun({ ...base(pid), date: "2026-12-07", km: 3, seconds: 1200 }, undefined, db);
      await saveRun(base(pid), undefined, db);
      await deleteRun(old, db);
      expect((await db.runPlans.get(pid))!.targetValue).toBe(3000);
    });

    it("ohne Max-HF und Alter: keine Grenzen, Steigerung trotzdem", async () => {
      const pid = await addPlan();
      const id = await saveRun(base(pid), undefined, db);
      expect(await db.runs.get(id)).toMatchObject({ hrZone: null, hrZoneMin: null, hrZoneMax: null });
      expect((await db.runPlans.get(pid))!.targetValue).toBe(3000);
    });
  });
});

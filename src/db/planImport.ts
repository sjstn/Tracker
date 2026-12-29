import { db, getSettings, RUN_PLAN_FIELD_DEFAULTS, type AppDB } from "./db";
import { saveWeekSetup } from "./schedule";
import type { TrainingRef } from "./types";
import { progressionReset } from "../lib/endurance";
import { isoDate } from "../lib/format";
import {
  canCreateExercise, resolveNames, routineExerciseFields, runPlanFields, setTemplateRows, usedExercises,
  type ConflictChoice, type ExerciseChoice, type PlanFile,
} from "../lib/planImport";
import { nameKey } from "../lib/presets";

export interface PlanImportChoices {
  /** Je Übung der Datei (gleicher Index wie plan.exercises) */
  exercises: ExerciseChoice[];
  /** Je Training bzw. Ausdauer-Art der Datei; nur bei gleichem Namen wichtig, Standard Kopie */
  routines: ConflictChoice[];
  runPlans: ConflictChoice[];
  /** Musterwoche übernehmen */
  week: boolean;
}
export interface PlanImportResult { routines: number; runPlans: number; exercises: number; replaced: number }

export class PlanImportError extends Error {}
export const RUNNING_WORKOUT = "Gerade läuft ein Training. Beende oder verwirf es zuerst, dann kannst du den Plan importieren.";

/**
 * Legt Trainings, Ausdauer-Arten, fehlende Übungen und optional die Musterwoche an, alles oder nichts.
 * Verlauf, Läufe, Gewicht und Ziele bleiben unberührt; vorhandene Übungen werden nicht geändert.
 */
export async function applyPlanImport(plan: PlanFile, choices: PlanImportChoices, today = isoDate(), database: AppDB = db): Promise<PlanImportResult> {
  const tables = [database.settings, database.exercises, database.routines, database.routineExercises, database.setTemplates,
    database.runPlans, database.planDays, database.drafts];
  return database.transaction("rw", tables, async () => {
    if (await database.drafts.get("current")) throw new PlanImportError(RUNNING_WORKOUT);
    const result: PlanImportResult = { routines: 0, runPlans: 0, exercises: 0, replaced: 0 };

    // Übungen: jede Datei-Übung genau einmal auflösen, auch wenn sie in mehreren Trainings steht
    const existing = await database.exercises.toArray();
    const ids = new Map<number, number>();
    for (const i of usedExercises(plan)) {
      const ex = plan.exercises[i];
      const c = choices.exercises[i];
      if (c?.kind === "existing") {
        if (!existing.some((e) => e.id === c.id)) throw new PlanImportError(`${ex.name}: Die gewählte Übung gibt es nicht mehr.`);
        ids.set(i, c.id);
      } else if (c?.kind === "new") {
        if (!canCreateExercise(ex, existing)) throw new PlanImportError(`${ex.name}: Diese Übung gibt es schon. Wähl sie in der Zuordnung aus.`);
        const id = (await database.exercises.add({ name: ex.name, muscleGroup: ex.muscleGroup, custom: true })) as number;
        existing.push({ id, name: ex.name, muscleGroup: ex.muscleGroup, custom: true });
        ids.set(i, id);
        result.exercises++;
      } else throw new PlanImportError(`${ex.name}: Ordne die Übung zu.`);
    }

    // Kraftpläne: Ersetzen behält die ID und schreibt nur Übungen und Sätze neu
    const routines = await database.routines.toArray();
    let order = Math.max(-1, ...routines.map((r) => r.order)) + 1;
    const routineIds = new Map<string, number>();
    const routineNames = resolveNames(plan.routines.map((r) => r.name), choices.routines, routines);
    for (const [i, r] of plan.routines.entries()) {
      const { name, replaceId } = routineNames[i];
      let id: number;
      if (replaceId !== null) {
        id = replaceId;
        const old = await database.routineExercises.where("routineId").equals(id).primaryKeys();
        await database.setTemplates.where("routineExerciseId").anyOf(old as number[]).delete();
        await database.routineExercises.bulkDelete(old);
        result.replaced++;
      } else {
        id = (await database.routines.add({ name, order: order++ })) as number;
        result.routines++;
      }
      routineIds.set(nameKey(r.name), id);
      for (const [j, x] of r.exercises.entries()) {
        const reId = (await database.routineExercises.add({ routineId: id, exerciseId: ids.get(x.exercise)!, order: j, ...routineExerciseFields(x) })) as number;
        await database.setTemplates.bulkAdd(setTemplateRows(x).map((t) => ({ ...t, routineExerciseId: reId })));
      }
    }

    // Ausdauer-Arten: Ersetzen behält ID und Reihenfolge; anderes Ziel oder andere Sportart setzt die letzte Steigerung zurück
    const runPlans = await database.runPlans.toArray();
    let runOrder = Math.max(-1, ...runPlans.map((p) => p.order)) + 1;
    const runPlanIds = new Map<string, number>();
    const runNames = resolveNames(plan.runPlans.map((p) => p.name), choices.runPlans, runPlans);
    for (const [i, p] of plan.runPlans.entries()) {
      const { name, replaceId } = runNames[i];
      const fields = { ...runPlanFields(p), name };
      let id: number;
      if (replaceId !== null) {
        id = replaceId;
        const old = runPlans.find((x) => x.id === id)!;
        await database.runPlans.update(id, { ...fields, ...progressionReset(old, fields) });
        result.replaced++;
      } else {
        id = (await database.runPlans.add({ ...RUN_PLAN_FIELD_DEFAULTS, ...fields, order: runOrder++ })) as number;
        result.runPlans++;
      }
      runPlanIds.set(nameKey(p.name), id);
    }

    // Musterwoche über saveWeekSetup: erledigte und ausgelassene Termine bleiben, verweist auf die gespeicherten IDs (auch Kopien)
    if (choices.week && plan.week) {
      const weekTemplate: TrainingRef[][] = plan.week.days.map((day) => day.map((ref): TrainingRef => (
        { kind: ref.kind, id: (ref.kind === "routine" ? routineIds : runPlanIds).get(nameKey(ref.name))! })));
      const s = await getSettings(database);
      if (JSON.stringify(weekTemplate) !== JSON.stringify(s.weekTemplate) || plan.week.shiftMode !== s.shiftMode) {
        await saveWeekSetup({ weekTemplate, shiftMode: plan.week.shiftMode }, today, database);
      }
    }
    return result;
  });
}

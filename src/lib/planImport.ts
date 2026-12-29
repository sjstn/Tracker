// Trainingsplan-Datei ("tracker-plan"): Trainings, Ausdauer-Arten und optional die Musterwoche.
// Hier nur Parsen, Prüfen und Zuordnen ohne Datenbank; gespeichert wird in db/planImport.ts.
import { MUSCLE_GROUPS } from "../db/db";
import type { Exercise, HrZone, RunPlan, SetType, ShiftMode, Sport } from "../db/types";
import { nameKey } from "./presets";
import { SPORTS } from "./sports";

export const PLAN_FORMAT = "tracker-plan";
export const PLAN_VERSION = 1;

export interface PlanExercise { name: string; aliases: string[]; muscleGroup: string }
export interface PlanRoutineExercise {
  /** Index in PlanFile.exercises */
  exercise: number;
  warmupSets: number;
  sets: number;
  reps: [number, number];
  incrementKg: number | null;
}
export interface PlanRoutine { name: string; exercises: PlanRoutineExercise[] }
export interface PlanRunPlan {
  name: string;
  sport: Sport;
  targetMinutes: number;
  hrZone: HrZone | null;
  incrementMinutes: number | null;
  capMinutes: number | null;
}
export type PlanRef = { kind: "routine" | "runPlan"; name: string };
export interface PlanWeek { shiftMode: ShiftMode; days: PlanRef[][] }
export interface PlanFile {
  name: string;
  notes: string[];
  exercises: PlanExercise[];
  routines: PlanRoutine[];
  runPlans: PlanRunPlan[];
  week: PlanWeek | null;
}

export type ParseResult = { ok: true; plan: PlanFile } | { ok: false; errors: string[] };

export const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const quote = (s: string) => `„${s}“`;

/** Liest und prüft eine Plan-Datei. Gibt alle gefundenen Fehler zurück, nicht nur den ersten. */
export function parsePlanFile(text: string): ParseResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, errors: ["Das ist kein gültiges JSON. Prüf Klammern, Kommas und Anführungszeichen."] }; }
  if (!isObj(raw)) return { ok: false, errors: ["Die Datei muss ein JSON-Objekt { … } enthalten."] };
  if (raw.app === "tracker") {
    return { ok: false, errors: ["Das ist eine Sicherung, kein Trainingsplan. Spiel sie unter Ich → Daten und Sicherung mit „Sicherung laden“ ein. Achtung: Sie ersetzt alle Daten."] };
  }
  if (raw.format !== PLAN_FORMAT) return { ok: false, errors: [`Das ist keine Trainingsplan-Datei: "format" muss "${PLAN_FORMAT}" sein.`] };
  if (raw.version !== PLAN_VERSION) return { ok: false, errors: [`Version ${JSON.stringify(raw.version ?? null)} kennt die App nicht. Unterstützt wird Version ${PLAN_VERSION}.`] };

  const errors: string[] = [];
  const err = (msg: string) => errors.push(msg);

  const name = isText(raw.name) ? raw.name.trim() : "";
  if (!name) err("Name des Plans fehlt (\"name\").");

  let notes: string[] = [];
  if (raw.notes !== undefined) {
    if (!Array.isArray(raw.notes) || !raw.notes.every((n) => typeof n === "string")) err("Hinweise (\"notes\") müssen eine Liste von Texten sein.");
    else notes = raw.notes.map((n) => n.trim()).filter(Boolean);
  }

  const list = (key: string, label: string): unknown[] => {
    const v = raw[key];
    if (v === undefined) return [];
    if (!Array.isArray(v)) { err(`${label} ("${key}") müssen eine Liste sein.`); return []; }
    return v;
  };

  /* ---------- Übungen ---------- */
  const exercises: PlanExercise[] = [];
  const exerciseKeys = new Map<string, number>(); // Name oder Alias → Index
  list("exercises", "Übungen").forEach((e, i) => {
    const at = `Übung ${i + 1}`;
    if (!isObj(e)) { err(`${at}: muss ein Objekt sein.`); return; }
    if (!isText(e.name)) { err(`${at}: Name fehlt.`); return; }
    const exName = e.name.trim();
    const where = `Übung ${quote(exName)}`;
    let aliases: string[] = [];
    if (e.aliases !== undefined) {
      if (!Array.isArray(e.aliases) || !e.aliases.every(isText)) err(`${where}: Aliase müssen eine Liste von Namen sein.`);
      else aliases = e.aliases.map((a) => a.trim());
    }
    if (!isText(e.muscleGroup)) err(`${where}: Muskelgruppe fehlt.`);
    else if (!(MUSCLE_GROUPS as readonly string[]).includes(e.muscleGroup.trim())) {
      err(`${where}: Muskelgruppe ${quote(e.muscleGroup)} gibt es nicht. Erlaubt: ${MUSCLE_GROUPS.join(", ")}.`);
    }
    const idx = exercises.length;
    for (const n of [exName, ...aliases]) {
      const k = nameKey(n);
      const other = exerciseKeys.get(k);
      if (other === idx) continue; // Alias gleich Name: harmlos
      if (other !== undefined) err(`${where}: ${quote(n)} kommt in der Datei schon bei ${quote(exercises[other].name)} vor.`);
      else exerciseKeys.set(k, idx);
    }
    exercises.push({ name: exName, aliases, muscleGroup: isText(e.muscleGroup) ? e.muscleGroup.trim() : "" });
  });

  /* ---------- Trainings ---------- */
  const routines: PlanRoutine[] = [];
  const routineKeys = new Set<string>();
  list("routines", "Trainings").forEach((r, i) => {
    if (!isObj(r)) { err(`Training ${i + 1}: muss ein Objekt sein.`); return; }
    if (!isText(r.name)) { err(`Training ${i + 1}: Name fehlt.`); return; }
    const rName = r.name.trim();
    if (routineKeys.has(nameKey(rName))) err(`Training ${quote(rName)} kommt mehrfach vor.`);
    routineKeys.add(nameKey(rName));
    const items: PlanRoutineExercise[] = [];
    if (!Array.isArray(r.exercises) || !r.exercises.length) err(`${rName}: Übungen fehlen.`);
    else r.exercises.forEach((x, j) => {
      if (!isObj(x)) { err(`${rName}, Übung ${j + 1}: muss ein Objekt sein.`); return; }
      if (!isText(x.exercise)) { err(`${rName}, Übung ${j + 1}: Name der Übung fehlt ("exercise").`); return; }
      const at = `${rName}, ${x.exercise.trim()}`;
      const ex = exerciseKeys.get(nameKey(x.exercise));
      if (ex === undefined) err(`${at}: Übung steht nicht in der Liste "exercises".`);
      const warm = x.warmupSets ?? 0;
      if (!isInt(warm, 0, 5)) err(`${at}: Aufwärmsätze müssen eine ganze Zahl von 0 bis 5 sein.`);
      if (x.sets === undefined) err(`${at}: Sätze fehlen.`);
      else if (!isInt(x.sets, 1, 10)) err(`${at}: Sätze müssen eine ganze Zahl von 1 bis 10 sein.`);
      let reps: [number, number] | null = null;
      if (x.reps === undefined) err(`${at}: Wiederholungen fehlen.`);
      else if (!Array.isArray(x.reps) || x.reps.length !== 2 || !x.reps.every((n) => isInt(n, 1, 100))) {
        err(`${at}: Wiederholungen als [von, bis] angeben, ganze Zahlen von 1 bis 100, z. B. [8, 12].`);
      } else if (x.reps[0] > x.reps[1]) err(`${at}: Wiederholungen ${x.reps[0]} bis ${x.reps[1]}: „von“ ist größer als „bis“.`);
      else reps = [x.reps[0], x.reps[1]];
      const inc = x.incrementKg ?? null;
      if (inc !== null && !isNum(inc, 0.25, 50)) err(`${at}: Steigerung muss zwischen 0,25 und 50 kg liegen.`);
      if (ex !== undefined && reps && isInt(warm, 0, 5) && isInt(x.sets, 1, 10) && (inc === null || isNum(inc, 0.25, 50))) {
        items.push({ exercise: ex, warmupSets: warm, sets: x.sets, reps, incrementKg: inc });
      }
    });
    routines.push({ name: rName, exercises: items });
  });

  /* ---------- Ausdauer-Arten ---------- */
  const runPlans: PlanRunPlan[] = [];
  const runKeys = new Set<string>();
  list("runPlans", "Ausdauer-Arten").forEach((p, i) => {
    if (!isObj(p)) { err(`Ausdauer-Art ${i + 1}: muss ein Objekt sein.`); return; }
    if (!isText(p.name)) { err(`Ausdauer-Art ${i + 1}: Name fehlt.`); return; }
    const pName = p.name.trim();
    if (runKeys.has(nameKey(pName))) err(`Ausdauer-Art ${quote(pName)} kommt mehrfach vor.`);
    runKeys.add(nameKey(pName));
    const sport = p.sport ?? "run";
    const sportOk = SPORTS.some((s) => s.id === sport);
    if (!sportOk) err(`${pName}: Sportart ${JSON.stringify(sport)} gibt es nicht. Erlaubt: ${SPORTS.map((s) => s.id).join(", ")}.`);
    const target = p.targetMinutes;
    if (target === undefined) err(`${pName}: Dauer fehlt ("targetMinutes").`);
    else if (!isNum(target, 1, 600)) err(`${pName}: Dauer muss zwischen 1 und 600 Minuten liegen.`);
    const zone = p.hrZone ?? null;
    if (zone !== null && !isInt(zone, 1, 5)) err(`${pName}: Pulszone muss 1 bis 5 sein.`);
    const inc = p.incrementMinutes ?? null, cap = p.capMinutes ?? null;
    if (inc !== null && !isNum(inc, 0.5, 60)) err(`${pName}: Steigerung muss zwischen 0,5 und 60 Minuten liegen.`);
    if (cap !== null && !isNum(cap, 1, 600)) err(`${pName}: Obergrenze muss zwischen 1 und 600 Minuten liegen.`);
    if ((inc === null) !== (cap === null)) err(`${pName}: Steigerung und Obergrenze nur zusammen angeben ("incrementMinutes" und "capMinutes").`);
    if (isNum(cap, 1, 600) && isNum(target, 1, 600) && cap < target) err(`${pName}: Obergrenze ${cap} min liegt unter der Dauer ${target} min.`);
    runPlans.push({
      name: pName, sport: sportOk ? (sport as Sport) : "run", targetMinutes: isNum(target, 1, 600) ? target : 0,
      hrZone: isInt(zone, 1, 5) ? (zone as HrZone) : null, incrementMinutes: inc as number | null, capMinutes: cap as number | null,
    });
  });

  if (!routines.length && !runPlans.length) err("Die Datei enthält weder Trainings (\"routines\") noch Ausdauer-Arten (\"runPlans\").");

  /* ---------- Musterwoche ---------- */
  let week: PlanWeek | null = null;
  if (raw.week !== undefined && raw.week !== null) {
    const w = raw.week;
    if (!isObj(w)) err("Woche (\"week\") muss ein Objekt sein.");
    else {
      const mode = w.shiftMode ?? "continuous";
      if (mode !== "continuous" && mode !== "fixedWeek") err(`Woche: "shiftMode" muss "continuous" oder "fixedWeek" sein.`);
      if (!Array.isArray(w.days) || w.days.length !== 7) {
        err(`Woche: genau 7 Tage nötig (Montag bis Sonntag), gefunden: ${Array.isArray(w.days) ? w.days.length : "keine"}.`);
      } else {
        const days: PlanRef[][] = w.days.map((d, i) => {
          const at = `Woche, ${WEEKDAYS[i]}`;
          if (!Array.isArray(d)) { err(`${at}: muss eine Liste sein, [] für Ruhetag.`); return []; }
          return d.flatMap((item, j): PlanRef[] => {
            const r = isObj(item) ? item : {};
            const hasR = "routine" in r, hasL = "runPlan" in r;
            if (hasR === hasL) { err(`${at}, Eintrag ${j + 1}: entweder "routine" oder "runPlan" angeben.`); return []; }
            const n = hasR ? r.routine : r.runPlan;
            if (!isText(n)) { err(`${at}, Eintrag ${j + 1}: Name fehlt.`); return []; }
            const known = hasR ? routines.find((x) => nameKey(x.name) === nameKey(n)) : runPlans.find((x) => nameKey(x.name) === nameKey(n));
            if (!known) { err(`${at}: ${hasR ? "Training" : "Ausdauer-Art"} ${quote(n.trim())} steht nicht in der Datei.`); return []; }
            return [{ kind: hasR ? "routine" : "runPlan", name: known.name }];
          });
        });
        if (mode === "continuous" || mode === "fixedWeek") week = { shiftMode: mode, days };
      }
    }
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, plan: { name, notes, exercises, routines, runPlans, week } };
}

/* ---------- Übungen zuordnen ---------- */

/** existing = vorhandene Übung, new = neu anlegen (eigene Übung mit Muskelgruppe aus der Datei). */
export type ExerciseChoice = { kind: "existing"; id: number } | { kind: "new" };
export interface ExerciseMatch { id: number; via: string | null }

/** Treffer über den Namen, sonst über die Aliase in Reihenfolge. Groß-/Kleinschreibung und Leerzeichen am Rand egal. */
export function matchExercise(ex: PlanExercise, existing: Pick<Exercise, "id" | "name">[]): ExerciseMatch | null {
  const sorted = [...existing].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  for (const [i, n] of [ex.name, ...ex.aliases].entries()) {
    const hit = sorted.find((e) => nameKey(e.name) === nameKey(n));
    if (hit) return { id: hit.id!, via: i === 0 ? null : n };
  }
  return null;
}

/** Neu anlegen nur, wenn es den Namen noch nicht gibt; sonst entstünde dieselbe Übung doppelt. */
export const canCreateExercise = (ex: PlanExercise, existing: Pick<Exercise, "name">[]) => !existing.some((e) => nameKey(e.name) === nameKey(ex.name));

/** Indizes der Übungen, die in mindestens einem Training vorkommen. Nur diese werden zugeordnet und angelegt. */
export function usedExercises(plan: PlanFile): number[] {
  const used = new Set(plan.routines.flatMap((r) => r.exercises.map((x) => x.exercise)));
  return plan.exercises.map((_, i) => i).filter((i) => used.has(i));
}

/** Vorbelegung: Treffer oder neu. Je Datei-Übung genau ein Eintrag, egal in wie vielen Trainings sie steht. */
export function initialExerciseChoices(plan: PlanFile, existing: Pick<Exercise, "id" | "name">[]): ExerciseChoice[] {
  return plan.exercises.map((ex) => {
    const m = matchExercise(ex, existing);
    return m ? { kind: "existing", id: m.id } : { kind: "new" };
  });
}

/* ---------- Gleichnamige Trainings ---------- */

export type ConflictChoice = "copy" | "replace";

/** Vorhandenes Element mit gleichem Namen (das erste in der Sortierung), sonst null. */
export function sameName<T extends { id?: number; name: string; order: number }>(name: string, existing: T[]): T | null {
  return [...existing].sort((a, b) => a.order - b.order || (a.id ?? 0) - (b.id ?? 0)).find((x) => nameKey(x.name) === nameKey(name)) ?? null;
}

/** Eindeutiger Name für eine Kopie: „Push (2)“, „Push (3)“ … */
export function copyName(name: string, taken: Iterable<string>): string {
  const keys = new Set([...taken].map(nameKey));
  for (let n = 2; ; n++) {
    const candidate = `${name} (${n})`;
    if (!keys.has(nameKey(candidate))) return candidate;
  }
}

export interface ResolvedName { name: string; replaceId: number | null }

/**
 * Endgültige Namen für Trainings oder Ausdauer-Arten der Datei. Ohne Konflikt der Name aus der Datei;
 * bei Konflikt Ersetzen (gleiche ID) oder Kopie mit neuem Namen, der weder vorhanden ist noch in der Datei vorkommt.
 */
export function resolveNames<T extends { id?: number; name: string; order: number }>(
  fileNames: string[], choices: ConflictChoice[], existing: T[],
): ResolvedName[] {
  const taken = [...existing.map((x) => x.name), ...fileNames];
  return fileNames.map((name, i) => {
    const hit = sameName(name, existing);
    if (!hit) return { name, replaceId: null };
    if ((choices[i] ?? "copy") === "replace") return { name: hit.name, replaceId: hit.id! };
    const copy = copyName(name, taken);
    taken.push(copy);
    return { name: copy, replaceId: null };
  });
}

/* ---------- Umrechnen in Datenbank-Zeilen ---------- */

/** Wiederholungsbereich und Steigerung liegen an der Übung im Plan, nicht an jedem Satz. */
export function routineExerciseFields(x: PlanRoutineExercise) {
  return {
    repTargetMin: x.reps[0], repTargetMax: x.reps[1],
    ...(x.incrementKg !== null ? { incrementType: "fixed" as const, incrementValue: x.incrementKg } : {}),
  };
}

/** Aufwärmsätze zuerst, Slots fortlaufend ab 1. Die Progression findet die Historie über Übung + Slot. */
export function setTemplateRows(x: Pick<PlanRoutineExercise, "warmupSets" | "sets">): { slotNumber: number; type: SetType }[] {
  return [...Array(x.warmupSets + x.sets)].map((_, i) => ({ slotNumber: i + 1, type: i < x.warmupSets ? "warmup" : "working" }));
}

/** Ausdauer-Art aus der Datei: Dauer-Ziel, Minuten in Sekunden. */
export function runPlanFields(p: PlanRunPlan): Pick<RunPlan, "name" | "sport" | "swimStyle" | "targetKind" | "targetValue" | "paceMin" | "paceMax" | "hrZone" | "incrementType" | "incrementValue" | "targetCap" | "intervals" | "pauseSeconds"> {
  const sec = (m: number) => Math.round(m * 60);
  return {
    name: p.name, sport: p.sport, swimStyle: null, targetKind: "duration", targetValue: sec(p.targetMinutes), paceMin: null, paceMax: null,
    hrZone: p.hrZone,
    incrementType: p.incrementMinutes !== null ? "fixed" : null,
    incrementValue: p.incrementMinutes !== null ? sec(p.incrementMinutes) : null,
    targetCap: p.capMinutes !== null ? sec(p.capMinutes) : null,
    intervals: null, pauseSeconds: null,
  };
}

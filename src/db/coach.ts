import { useLiveQuery } from "dexie-react-hooks";
import { db, getSettings, type AppDB } from "./db";
import type { CoachTargets, Settings } from "./types";
import {
  coachHints, coachTargets, dismissHint, planInput, pruneDismissed, visibleHints, weekInput,
  type CoachSnapshot, type Hint, type WeekInput,
} from "../lib/coach";
import { effectiveMaxHr } from "../lib/hrZones";
import { currentAge } from "../lib/profile";

export async function coachSnapshot(database: AppDB = db): Promise<{ settings: Settings; snap: CoachSnapshot }> {
  const [settings, exercises, routines, routineExercises, setTemplates, runPlans, sessions, sets, runs, planDays] = await Promise.all([
    getSettings(database), database.exercises.toArray(), database.routines.toArray(), database.routineExercises.toArray(),
    database.setTemplates.toArray(), database.runPlans.toArray(), database.sessions.toArray(), database.loggedSets.toArray(),
    database.runs.toArray(), database.planDays.toArray(),
  ]);
  const maxHr = effectiveMaxHr(settings.maxHr, currentAge(settings))?.value ?? null;
  return {
    settings,
    snap: { maxHr, exercises, routines, routineExercises, setTemplates, runPlans, sessions, sets, runs, planDays, template: settings.weekTemplate },
  };
}

export interface CoachView {
  settings: Settings;
  targets: CoachTargets;
  input: WeekInput;
  /** Sichtbare Hinweise, wichtigste zuerst */
  hints: Hint[];
  /** Weggetippte Hinweise dieser Ansicht */
  hidden: number;
  /** Gibt es überhaupt Einträge oder eine Musterwoche? */
  hasData: boolean;
}

/** Wochen-Check für die Woche ab `monday` bzw. Plan-Check der Musterwoche. */
export function useCoach(mode: "week" | "plan", monday: string, today: string): CoachView | undefined {
  return useLiveQuery(async () => {
    const { settings, snap } = await coachSnapshot();
    const targets = coachTargets(settings);
    const input = mode === "plan" ? planInput(snap) : weekInput(monday, today, snap);
    const all = coachHints(input, targets);
    const hints = visibleHints(all, settings.coachDismissed, mode, monday);
    const hasData = snap.sessions.length + snap.runs.length > 0 || settings.weekTemplate.some((d) => d.length > 0);
    return { settings, targets, input, hints, hidden: all.length - hints.length, hasData };
  }, [mode, monday, today]);
}

export async function dismissCoachHint(hint: Hint, scope: "week" | "plan", monday: string, database: AppDB = db) {
  await database.transaction("rw", database.settings, async () => {
    const s = await getSettings(database);
    await database.settings.put({ ...s, coachDismissed: dismissHint(pruneDismissed(s.coachDismissed, monday), hint, scope, monday) });
  });
}

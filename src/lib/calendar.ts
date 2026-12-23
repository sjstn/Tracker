import type { CoachTargets, PlanDay, Run, WorkoutSession } from "../db/types";
import { actualWeek, type CoachSnapshot } from "./coach";
import { addDays } from "./days";
import { localDay } from "./format";
import { mondayOf } from "./weeks";

export type DayKind = "gym" | "run" | "both";

/** Art je Tag mit Einträgen. */
export function dayKinds(sessions: Pick<WorkoutSession, "performedAt">[], runs: Pick<Run, "date">[]): Map<string, DayKind> {
  const gym = new Set(sessions.map((s) => localDay(s.performedAt)));
  const run = new Set(runs.map((r) => r.date));
  const out = new Map<string, DayKind>();
  for (const d of gym) out.set(d, run.has(d) ? "both" : "gym");
  for (const d of run) if (!gym.has(d)) out.set(d, "run");
  return out;
}

/** Montage der letzten `n` Wochen bis zur Woche von `today`, älteste zuerst. */
export function calendarWeeks(today: string, n: number): string[] {
  const last = mondayOf(today);
  return [...Array(n)].map((_, i) => addDays(last, -7 * (n - 1 - i)));
}

export interface Streak { current: number; best: number }

/** Serien über Wochen, älteste zuerst, die letzte ist die laufende. Die laufende bricht die Serie nicht, solange sie noch nicht erfüllt ist. */
export function weekStreak(flags: boolean[]): Streak {
  let best = 0, run = 0;
  for (const f of flags) { run = f ? run + 1 : 0; best = Math.max(best, run); }
  let current = 0;
  const start = flags.length && !flags[flags.length - 1] ? flags.length - 2 : flags.length - 1;
  for (let i = start; i >= 0 && flags[i]; i--) current++;
  return { current, best };
}

/** Montage von der Woche des ersten Eintrags bis heute. */
export function weeksSince(first: string | null, today: string): string[] {
  if (!first) return [mondayOf(today)];
  const out: string[] = [];
  for (let m = mondayOf(first < today ? first : today); m <= today; m = addDays(m, 7)) out.push(m);
  return out;
}

/** Aktive Wochen und Wochen im Ziel (Ausdauer-Minuten und Mindestzahl Kraft) als Serien. */
export function streaks(snap: CoachSnapshot, targets: CoachTargets, today: string): { active: Streak; onTarget: Streak } {
  const days = [...snap.sessions.map((s) => localDay(s.performedAt)), ...snap.runs.map((r) => r.date)].filter((d) => d <= today).sort();
  const weeks = weeksSince(days[0] ?? null, today);
  const totals = weeks.map((m) => actualWeek(m, snap).totals);
  return {
    active: weekStreak(totals.map((t) => t.strength > 0 || t.enduranceSec > 0)),
    onTarget: weekStreak(totals.map((t) => (t.strength > 0 || t.enduranceSec > 0) && t.enduranceSec >= targets.enduranceMin * 60 && t.strength >= targets.strengthMin)),
  };
}

/** Termine des Zeitraums bis gestern: erledigte gegenüber allen (erledigt, ausgelassen, vergessen). */
export function planRate(planDays: PlanDay[], from: string, today: string): { done: number; total: number } {
  let done = 0, total = 0;
  for (const d of planDays) {
    if (d.date < from || d.date >= today) continue;
    for (const i of d.items) { total++; if (i.status === "done") done++; }
  }
  return { done, total };
}

/** Trainingstage im Zeitraum (inklusive). */
export const activeDaysBetween = (kinds: Map<string, DayKind>, from: string, to: string) =>
  [...kinds.keys()].filter((d) => d >= from && d <= to).length;

import type { BodyweightEntry, Exercise, Goal, LoggedSet, Run, Sport } from "../db/types";
import { addDays, daysBetween } from "./days";
import { clock, fmt, localDay, niceDate } from "./format";
import { bestFor } from "./fitAnalysis";
import { DISTANCE_TOLERANCE_KM, fmtDistance, sportLabel } from "./sports";

/* Ziele: reine Auswertung aus Sätzen, Ausdauer-Einheiten und Körpergewicht. */

export interface GoalData {
  exercises: Exercise[];
  sets: LoggedSet[];
  runs: Run[];
  bodyweight: BodyweightEntry[];
}

export interface GoalState {
  title: string;
  /** Aktueller Bestwert in der Einheit des Ziels; null = noch nichts da */
  current: number | null;
  currentText: string;
  targetText: string;
  /** 0–1 */
  progress: number;
  /** Erster Tag, an dem das Ziel erreicht war */
  reachedOn: string | null;
  hint: string;
}

/** Datenpunkt: Tag und Wert (kg, Sekunden, km). */
interface Point { day: string; value: number }

const TREND_DAYS = 28;
/** Kleiner ist besser (Zeit, Abnehmen)? */
const lowerIsBetter = (g: Goal, start: number | null) =>
  g.kind === "time" || (g.kind === "bodyweight" && start !== null && g.weight !== null && g.weight < start);

/** "25:00", "1:45:00" oder "25" (Minuten) → Sekunden; ungültig → NaN. */
export function parseDuration(v: string): number {
  const t = v.trim();
  let m = t.match(/^(\d{1,3})$/);
  if (m) return Number(m[1]) * 60;
  m = t.match(/^(\d{1,3})[:.,](\d{2})$/);
  if (m && Number(m[2]) < 60) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (m && Number(m[2]) < 60 && Number(m[3]) < 60) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return NaN;
}

function exerciseName(g: Goal, d: GoalData) {
  return d.exercises.find((e) => e.id === g.exerciseId)?.name ?? "Gelöschte Übung";
}

export function goalTitle(g: Goal, d: GoalData): string {
  switch (g.kind) {
    case "lift": return `${exerciseName(g, d)} ${fmt(g.weight ?? 0, 2)} kg${(g.reps ?? 1) > 1 ? ` × ${g.reps}` : ""}`;
    case "time": return `${sportLabel(g.sport ?? "run")} ${fmtDistance(g.sport ?? "run", g.km ?? 0)} unter ${clock(g.seconds ?? 0)}`;
    case "distance": return `${sportLabel(g.sport ?? "run")} ${fmtDistance(g.sport ?? "run", g.km ?? 0)} am Stück`;
    case "bodyweight": return `Körpergewicht ${fmt(g.weight ?? 0)} kg`;
  }
}

/** Alle Datenpunkte des Ziels, älteste zuerst. Zeit: auf die Strecke hochgerechnet. */
function points(g: Goal, d: GoalData): Point[] {
  const byDay = (a: Point, b: Point) => a.day.localeCompare(b.day);
  if (g.kind === "lift") {
    const reps = Math.max(1, g.reps ?? 1);
    return d.sets
      .filter((s) => s.exerciseId === g.exerciseId && s.completed && !s.isWarmup && s.reps >= reps && s.weight > 0)
      .map((s) => ({ day: localDay(s.performedAt), value: s.weight })).sort(byDay);
  }
  if (g.kind === "time" || g.kind === "distance") {
    const sport = g.sport ?? "run";
    const km = g.km ?? 0;
    const runs = d.runs.filter((r) => r.sport === sport && r.km > 0 && r.seconds > 0 && !r.intervals?.length);
    if (g.kind === "distance") return runs.map((r) => ({ day: r.date, value: r.km })).sort(byDay);
    // Bestzeit aus der Pulsuhr-Datei geht vor: echte Zeit auf der Strecke, auch mitten in einem längeren Lauf
    return runs.filter((r) => r.km >= km - DISTANCE_TOLERANCE_KM[sport])
      .map((r) => {
        const scaled = Math.round((r.seconds * km) / r.km);
        const best = bestFor(r, km);
        return { day: r.date, value: best !== null ? Math.min(best, scaled) : scaled };
      }).sort(byDay);
  }
  return d.bodyweight.map((b) => ({ day: localDay(b.recordedAt), value: b.weight })).sort(byDay);
}

const target = (g: Goal) => (g.kind === "lift" || g.kind === "bodyweight" ? g.weight : g.kind === "time" ? g.seconds : g.km) ?? 0;
const tolerance = (g: Goal) => (g.kind === "distance" ? DISTANCE_TOLERANCE_KM[g.sport ?? "run"] : 0);

/** Bestwert bis einschließlich `day`; beim Körpergewicht der letzte Eintrag. */
function bestUntil(g: Goal, pts: Point[], day: string, lower: boolean): number | null {
  const upTo = pts.filter((p) => p.day <= day);
  if (!upTo.length) return null;
  if (g.kind === "bodyweight") return upTo[upTo.length - 1].value;
  return upTo.reduce((b, p) => (lower ? Math.min(b, p.value) : Math.max(b, p.value)), lower ? Infinity : -Infinity);
}

/** Wert im Ziel-Format: kg, Zeit oder Distanz. */
export function fmtGoalValue(g: Goal, v: number): string {
  if (g.kind === "time") return clock(v);
  if (g.kind === "distance") return fmtDistance(g.sport ?? "run", v);
  return `${fmt(v, 2)} kg`;
}

/** Wert für den Startpunkt beim Anlegen. */
export function goalStartValue(g: Goal, d: GoalData, today: string): number | null {
  return bestUntil(g, points(g, d), today, lowerIsBetter(g, bodyStart(g, d, today)));
}

const bodyStart = (g: Goal, d: GoalData, today: string) => (g.kind === "bodyweight" ? g.startValue ?? bestUntil(g, points(g, d), today, false) : null);

export function evaluateGoal(g: Goal, d: GoalData, today: string): GoalState {
  const pts = points(g, d);
  const goal = target(g);
  const lower = lowerIsBetter(g, bodyStart(g, d, today));
  const current = bestUntil(g, pts, today, lower);
  const reached = (v: number) => (lower ? v <= goal : v >= goal - tolerance(g) - 1e-9);
  // Körpergewicht: erst ab dem Anlegen, sonst gilt ein alter Wert als erreicht
  const reachedOn = pts.find((p) => (g.kind !== "bodyweight" || p.day >= g.createdOn) && reached(p.value))?.day ?? null;

  const start = g.startValue;
  let progress = 0;
  if (current !== null) {
    if (reachedOn) progress = 1;
    else if (start !== null && (lower ? start > goal : start < goal)) progress = (start - current) / (start - goal);
    else progress = lower ? (current > 0 ? goal / current : 0) : goal > 0 ? current / goal : 0;
  }
  progress = Math.min(1, Math.max(0, progress));

  const base = {
    title: goalTitle(g, d), current, progress, reachedOn,
    currentText: current === null ? "–" : fmtGoalValue(g, current), targetText: fmtGoalValue(g, goal),
  };
  return { ...base, hint: goalHint(g, d, pts, current, goal, lower, reachedOn, today) };
}

function goalHint(g: Goal, d: GoalData, pts: Point[], current: number | null, goal: number, lower: boolean, reachedOn: string | null, today: string): string {
  if (reachedOn) return `Geschafft am ${dotted(niceDate(reachedOn))}`;
  if (current === null) {
    switch (g.kind) {
      case "lift": return `Noch kein Satz ${exerciseName(g, d)} mit mindestens ${Math.max(1, g.reps ?? 1)} Wdh. eingetragen.`;
      case "time": return `Noch keine Einheit über mindestens ${fmtDistance(g.sport ?? "run", g.km ?? 0)}. Lauf die Strecke einmal ruhig, dann siehst du, wo du stehst.`;
      case "distance": return "Noch keine passende Einheit eingetragen.";
      case "bodyweight": return "Trag unter „Ich“ dein Körpergewicht ein.";
    }
  }
  const gap = Math.abs(goal - current);
  const gapText = g.kind === "time" ? `Noch ${clock(gap)} schneller` : g.kind === "distance" ? `Noch ${fmtDistance(g.sport ?? "run", gap)}` : `Noch ${fmt(gap, 2)} kg`;

  // Tempo der letzten 4 Wochen
  const before = bestUntil(g, pts, addDays(today, -TREND_DAYS), lower);
  const change = before === null ? 0 : lower ? before - current : current - before;
  let trend = "";
  let eta: number | null = null;
  if (before !== null && change > 0) {
    eta = Math.ceil(gap / (change / 4));
    const changeText = g.kind === "time" ? `${clock(change)} schneller` : g.kind === "distance" ? `+${fmtDistance(g.sport ?? "run", change)}` : `${lower ? "−" : "+"}${fmt(change, 2)} kg`;
    trend = ` Zuletzt ${changeText} in 4 Wochen, bei dem Tempo etwa in ${eta} ${eta === 1 ? "Woche" : "Wochen"}.`;
  } else if (before !== null) {
    trend = g.kind === "bodyweight"
      ? " In den letzten 4 Wochen ging es nicht in diese Richtung."
      : g.kind === "lift" ? " Seit 4 Wochen kein neuer Bestwert. Bleib dran, die Progression schlägt dir das nächste Gewicht vor."
      : g.kind === "distance" ? " Steigere die längste Einheit um etwa 10 % pro Woche."
      : " Seit 4 Wochen keine neue Bestzeit. Ein Intervalltraining pro Woche macht schneller.";
  } else if (g.kind === "distance") {
    trend = " Steigere die längste Einheit um etwa 10 % pro Woche.";
  }

  let deadline = "";
  if (g.deadline && g.deadline >= today) {
    const weeks = Math.ceil(daysBetween(today, g.deadline) / 7);
    deadline = ` Bis ${niceDate(g.deadline)} ${weeks === 1 ? "bleibt 1 Woche" : `bleiben ${weeks} Wochen`}${eta !== null && eta > weeks ? ", es wird knapp" : ""}.`;
  } else if (g.deadline) {
    deadline = ` Das Zieldatum ${niceDate(g.deadline)} ist vorbei.`;
  }
  return `${gapText}.${trend}${deadline}`;
}

/** Satzende ohne doppelten Punkt nach Abkürzungen wie „Dez.“ */
const dotted = (t: string) => (t.endsWith(".") ? t : `${t}.`);

/** Offene Ziele zuerst (nach Fortschritt), dann erreichte (neueste zuerst). */
export function sortGoals<T extends { state: GoalState }>(list: T[]): { open: T[]; done: T[] } {
  const open = list.filter((x) => !x.state.reachedOn).sort((a, b) => b.state.progress - a.state.progress);
  const done = list.filter((x) => x.state.reachedOn).sort((a, b) => b.state.reachedOn!.localeCompare(a.state.reachedOn!));
  return { open, done };
}

export const SPORT_OPTIONS: Sport[] = ["run", "bike_indoor", "bike_outdoor", "swim"];

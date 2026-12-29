import type {
  CoachDismissal, CoachTargets, Exercise, Focus, LoggedSet, PlanDay, Routine, RoutineExercise, Run, RunPlan, SetTemplate, Sport, TrainingRef, WorkoutSession,
} from "../db/types";
import { addDays } from "./days";
import { localDay } from "./format";
import { zoneRange, type ZoneBounds } from "./hrZones";

/* Coach: feste Regeln über eine Woche (Mo–So). Reine Funktionen, die Datenbank liefert nur den Schnappschuss. */

export const COACH_GROUPS = ["Brust", "Rücken", "Beine", "Schultern", "Arme", "Bauch"] as const;
export type Group = (typeof COACH_GROUPS)[number];
const BIG: readonly Group[] = ["Brust", "Rücken", "Beine", "Schultern"];
const PLURAL: readonly Group[] = ["Beine", "Schultern", "Arme"];
export const isBigGroup = (g: Group) => BIG.includes(g);

/** Richtwerte je Fokus, abgesegnet am 23.12.2026 (siehe docs/superpowers/specs/2026-12-23-coach-design.md). */
export const FOCUS_TARGETS: Record<Focus, CoachTargets> = {
  gym: { enduranceMin: 90, easyShare: 80, strengthMin: 3, strengthMax: 5, bigSetsMin: 10, bigSetsMax: 20, smallSetsMin: 5, smallSetsMax: 12, restDaysMin: 1 },
  hybrid: { enduranceMin: 150, easyShare: 80, strengthMin: 2, strengthMax: 4, bigSetsMin: 8, bigSetsMax: 16, smallSetsMin: 4, smallSetsMax: 10, restDaysMin: 1 },
  cardio: { enduranceMin: 240, easyShare: 80, strengthMin: 2, strengthMax: 3, bigSetsMin: 4, bigSetsMax: 10, smallSetsMin: 0, smallSetsMax: 6, restDaysMin: 1 },
};
export const TARGET_KEYS = Object.keys(FOCUS_TARGETS.hybrid) as (keyof CoachTargets)[];

/** Richtwerte des Fokus, überschrieben von eigenen Werten. */
export function coachTargets(s: { focus: Focus; coachTargets: Partial<CoachTargets> }): CoachTargets {
  return { ...FOCUS_TARGETS[s.focus], ...s.coachTargets };
}

export const setRange = (t: CoachTargets, g: Group): [number, number] =>
  isBigGroup(g) ? [t.bigSetsMin, t.bigSetsMax] : [t.smallSetsMin, t.smallSetsMax];

// Feste Regeln
export const EASY_MIN_SECONDS = 90 * 60;
const RAMP_FACTOR = 1.3;
const RAMP_MIN_WEEKS = 2;
const RAMP_MIN_ENDURANCE_SEC = 60 * 60;
/** Etwa eine Stunde Zone 2 pro Woche, darunter sind 30 % mehr kein Risiko */
const RAMP_MIN_LOAD = 120;
const RAMP_MIN_SETS = 6;
const PULL_RATIO = 0.7;
const PULL_MIN_PUSH = 8;

/* ---------- Woche in Zahlen ---------- */

export type Intensity = "easy" | "hard" | "unknown";

export interface WeekTotals {
  enduranceSec: number;
  bySport: Partial<Record<Sport, number>>;
  easySec: number;
  hardSec: number;
  unknownSec: number;
  strength: number;
  sets: Record<Group, number>;
  /** Geplante Ausdauer ohne bekannte Dauer */
  noDuration: number;
  /** Belastung der Ausdauer: Minuten × Pulszone (1–5), siehe enduranceLoad */
  load: number;
}

export const emptyTotals = (): WeekTotals => ({
  enduranceSec: 0, bySport: {}, easySec: 0, hardSec: 0, unknownSec: 0, strength: 0,
  sets: Object.fromEntries(COACH_GROUPS.map((g) => [g, 0])) as Record<Group, number>, noDuration: 0, load: 0,
});

export function addTotals(a: WeekTotals, b: WeekTotals): WeekTotals {
  const out = emptyTotals();
  out.enduranceSec = a.enduranceSec + b.enduranceSec;
  out.easySec = a.easySec + b.easySec;
  out.hardSec = a.hardSec + b.hardSec;
  out.unknownSec = a.unknownSec + b.unknownSec;
  out.strength = a.strength + b.strength;
  out.noDuration = a.noDuration + b.noDuration;
  out.load = a.load + b.load;
  for (const g of COACH_GROUPS) out.sets[g] = a.sets[g] + b.sets[g];
  for (const src of [a.bySport, b.bySport]) for (const [s, v] of Object.entries(src) as [Sport, number][]) out.bySport[s] = (out.bySport[s] ?? 0) + v;
  return out;
}

function addEndurance(t: WeekTotals, sport: Sport, sec: number, intensity: Intensity) {
  t.enduranceSec += sec;
  t.bySport[sport] = (t.bySport[sport] ?? 0) + sec;
  if (intensity === "easy") t.easySec += sec;
  else if (intensity === "hard") t.hardSec += sec;
  else t.unknownSec += sec;
}

/** Anteil locker an der Ausdauer mit bekannter Intensität, 0–100; null ohne bekannte Intensität. */
export function easyPercent(t: WeekTotals): number | null {
  const known = t.easySec + t.hardSec;
  return known > 0 ? Math.round((t.easySec / known) * 100) : null;
}

/* ---------- Schnappschuss und Zählen ---------- */

export interface CoachSnapshot {
  /** Pulszonen (Uhr oder Max-HF), null = unbekannt */
  zones: ZoneBounds | null;
  exercises: Exercise[];
  routines: Routine[];
  routineExercises: RoutineExercise[];
  setTemplates: SetTemplate[];
  runPlans: RunPlan[];
  sessions: WorkoutSession[];
  sets: LoggedSet[];
  runs: Run[];
  planDays: PlanDay[];
  template: TrainingRef[][];
}

const isGroup = (g: string): g is Group => (COACH_GROUPS as readonly string[]).includes(g);

/** Locker oder hart: Intervalle hart; Durchschnittspuls unter Zone 3 locker; sonst gemerkte Zone, dann Zone der Art. */
export function runIntensity(run: Pick<Run, "intervals" | "avgHr" | "hrZone" | "runPlanId">, zones: ZoneBounds | null, plans: RunPlan[]): Intensity {
  if (run.intervals?.length) return "hard";
  if (run.avgHr && zones) return run.avgHr < zoneRange(zones, 3).min ? "easy" : "hard";
  const zone = run.hrZone ?? plans.find((p) => p.id === run.runPlanId)?.hrZone ?? null;
  return zone ? (zone <= 2 ? "easy" : "hard") : "unknown";
}

/* ---------- Belastung ---------- */

/** Ohne Puls und Zone: wie lockeres bis mittleres Training. Intervalle: wie Zone 4. */
const LOAD_UNKNOWN = 2;
const LOAD_INTERVALS = 4;

/**
 * Belastung einer Einheit: Minuten × Zone (Zone 1 zählt 1, Zone 5 zählt 5), nach Edwards.
 * Mit Zonen-Sekunden aus der Uhr genau je Zone, sonst über den Durchschnittspuls, die gemerkte Zone oder die Zone der Art.
 */
export function enduranceLoad(run: Pick<Run, "seconds" | "zoneSeconds" | "avgHr" | "hrZone" | "intervals" | "runPlanId">, zones: ZoneBounds | null, plans: RunPlan[]): number {
  const zs = run.zoneSeconds;
  const total = zs ? zs.reduce((a, b) => a + b, 0) : 0;
  if (zs && total > 0) return Math.round(zs.reduce((t, sec, i) => t + (sec / 60) * (i + 1), 0) * (run.seconds / total));
  const min = run.seconds / 60;
  if (run.intervals?.length) return Math.round(min * LOAD_INTERVALS);
  if (run.avgHr && zones) {
    let z = 1;
    for (const k of [5, 4, 3, 2]) if (run.avgHr >= zones[k - 1]) { z = k; break; }
    return Math.round(min * z);
  }
  const zone = run.hrZone ?? plans.find((p) => p.id === run.runPlanId)?.hrZone ?? null;
  return Math.round(min * (zone ?? LOAD_UNKNOWN));
}

/** Erwartete Belastung einer geplanten Art. */
const planLoad = (plan: RunPlan, sec: number) =>
  Math.round((sec / 60) * (plan.targetKind === "intervals" ? LOAD_INTERVALS : plan.hrZone ?? LOAD_UNKNOWN));

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Erwartete Dauer einer Ausdauer-Art in Sekunden; null, wenn nichts darauf schließen lässt. */
export function planSeconds(plan: RunPlan, runs: Run[]): number | null {
  if (plan.targetKind === "duration" && plan.targetValue > 0) return plan.targetValue;
  if (plan.targetKind === "intervals" && plan.intervals?.length && plan.intervals.every((i) => i.seconds)) {
    return plan.intervals.reduce((t, i) => t + i.seconds!, 0) + (plan.pauseSeconds ?? 0) * (plan.intervals.length - 1);
  }
  const recent = runs.filter((r) => r.runPlanId === plan.id && r.seconds > 0).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  return recent.length ? Math.round(median(recent.map((r) => r.seconds))) : null;
}

export const planIntensity = (plan: RunPlan): Intensity =>
  plan.targetKind === "intervals" ? "hard" : plan.hrZone ? (plan.hrZone <= 2 ? "easy" : "hard") : "unknown";

/** Was ein Training der Musterwoche zur Woche beiträgt. */
export function refTotals(ref: TrainingRef, snap: CoachSnapshot): WeekTotals {
  const t = emptyTotals();
  if (ref.kind === "routine") {
    if (!snap.routines.some((r) => r.id === ref.id)) return t;
    t.strength = 1;
    for (const re of snap.routineExercises.filter((x) => x.routineId === ref.id)) {
      const g = snap.exercises.find((e) => e.id === re.exerciseId)?.muscleGroup ?? "";
      if (!isGroup(g)) continue;
      t.sets[g] += snap.setTemplates.filter((s) => s.routineExerciseId === re.id && s.type === "working").length;
    }
    return t;
  }
  const plan = snap.runPlans.find((p) => p.id === ref.id);
  if (!plan) return t;
  const sec = planSeconds(plan, snap.runs);
  if (sec === null) t.noDuration = 1;
  else { addEndurance(t, plan.sport, sec, planIntensity(plan)); t.load += planLoad(plan, sec); }
  return t;
}

export interface PlannedWeek { totals: WeekTotals; restDays: number }

/** Plan-Check: jedes Training der Musterwoche einmal gemacht. */
export function templateWeek(snap: CoachSnapshot): PlannedWeek {
  let totals = emptyTotals();
  for (const day of snap.template) for (const ref of day) totals = addTotals(totals, refTotals(ref, snap));
  return { totals, restDays: snap.template.filter((d) => d.length === 0).length };
}

/** Eingetragenes einer Woche und die Tage mit Training. */
export function actualWeek(monday: string, snap: CoachSnapshot): { totals: WeekTotals; activeDays: Set<string> } {
  const sunday = addDays(monday, 6);
  const inWeek = (d: string) => d >= monday && d <= sunday;
  const t = emptyTotals();
  const activeDays = new Set<string>();
  const groupOf = new Map(snap.exercises.map((e) => [e.id!, e.muscleGroup]));
  for (const s of snap.sessions) {
    const day = localDay(s.performedAt);
    if (!inWeek(day)) continue;
    t.strength++;
    activeDays.add(day);
  }
  for (const s of snap.sets) {
    if (!s.completed || s.isWarmup || !inWeek(localDay(s.performedAt))) continue;
    const g = groupOf.get(s.exerciseId) ?? "";
    if (isGroup(g)) t.sets[g]++;
  }
  for (const r of snap.runs) {
    if (!inWeek(r.date)) continue;
    activeDays.add(r.date);
    t.load += enduranceLoad(r, snap.zones, snap.runPlans);
    const zs = r.zoneSeconds;
    const zTotal = zs ? zs.reduce((a, b) => a + b, 0) : 0;
    if (zs && zTotal > 0) {
      // Pulskurve aus der Uhr: Zeit genau nach Zonen aufteilen
      const easy = Math.round((r.seconds * (zs[0] + zs[1])) / zTotal);
      addEndurance(t, r.sport, easy, "easy");
      addEndurance(t, r.sport, r.seconds - easy, "hard");
    } else {
      addEndurance(t, r.sport, r.seconds, runIntensity(r, snap.zones, snap.runPlans));
    }
  }
  return { totals: t, activeDays };
}

export interface WeekInput {
  mode: "week" | "plan";
  /** Eingetragen; beim Plan-Check leer */
  actual: WeekTotals;
  /** Noch offen geplant (Woche) bzw. die ganze Musterwoche (Plan) */
  planned: WeekTotals;
  /** Ruhetage, wenn alles Geplante gemacht wird */
  restDays: number;
  /** Eingetragenes der 4 Wochen davor, älteste zuerst; nur Wochen-Check */
  history: WeekTotals[];
  /** Die Musterwoche, für „Für diesen Plan ausblenden“ */
  template: PlannedWeek;
}

/** Wochen-Check: Eingetragenes plus offene Termine ab heute bis Sonntag. Vergangene Wochen ohne Offenes. */
export function weekInput(monday: string, today: string, snap: CoachSnapshot): WeekInput {
  const sunday = addDays(monday, 6);
  const { totals: actual, activeDays } = actualWeek(monday, snap);
  let planned = emptyTotals();
  const busy = new Set(activeDays);
  for (const d of snap.planDays) {
    if (d.date < today || d.date < monday || d.date > sunday) continue;
    const open = d.items.filter((i) => i.status === "planned");
    if (open.length) busy.add(d.date);
    for (const i of open) planned = addTotals(planned, refTotals(i.ref, snap));
  }
  const history = [4, 3, 2, 1].map((k) => actualWeek(addDays(monday, -7 * k), snap).totals);
  return { mode: "week", actual, planned, restDays: 7 - busy.size, history, template: templateWeek(snap) };
}

export function planInput(snap: CoachSnapshot): WeekInput {
  const template = templateWeek(snap);
  return { mode: "plan", actual: emptyTotals(), planned: template.totals, restDays: template.restDays, history: [], template };
}

/* ---------- Hinweise ---------- */

export interface Hint {
  key: string;
  tone: "over" | "under";
  /** Höher = wichtiger */
  weight: number;
  title: string;
  text: string;
  /** Wert der Musterwoche für diese Regel; null = nur „Diese Woche ausblenden“ */
  planValue: number | null;
}

const min = (sec: number) => Math.round(sec / 60);
const sets = (n: number) => `${n} ${n === 1 ? "Satz" : "Sätzen"}`;
const satz = (n: number) => `${n} ${n === 1 ? "Satz" : "Sätze"}`;
const units = (n: number) => `${n} ${n === 1 ? "Einheit" : "Einheiten"}`;
const pct = (a: number, b: number) => Math.round(((a - b) / Math.max(b, 1)) * 100);
/** Abweichung für die Reihenfolge, 0–100 */
const short = (lo: number, v: number) => Math.round(((lo - v) / Math.max(lo, 1)) * 100);
const above = (v: number, hi: number) => Math.min(100, Math.round(((v - hi) / Math.max(hi, 1)) * 100));

/** Regeln anwenden; Ergebnis nach Wichtigkeit sortiert. */
export function coachHints(input: WeekInput, t: CoachTargets): Hint[] {
  const { mode, actual, planned } = input;
  const plan = mode === "plan";
  const all = addTotals(actual, planned);
  // „Zu viel“ zählt beim Wochen-Check erst, wenn es eingetragen ist
  const done = plan ? planned : actual;
  const tpl = input.template.totals;
  const hints: Hint[] = [];
  const add = (h: Hint) => hints.push(h);

  /* Ausdauer */
  const allMin = min(all.enduranceSec);
  if (t.enduranceMin > 0 && allMin < t.enduranceMin) {
    const missing = t.enduranceMin - allMin;
    const noDur = all.noDuration ? ` ${units(all.noDuration)} ohne bekannte Dauer ${all.noDuration === 1 ? "ist" : "sind"} nicht mitgezählt.` : "";
    add({
      key: "endurance-low", tone: "under", weight: 50 + short(t.enduranceMin, allMin) / 2, planValue: min(tpl.enduranceSec), title: "Wenig Ausdauer",
      text: plan
        ? `Die Musterwoche hat ${allMin} min Ausdauer, Richtwert ${t.enduranceMin} min.${noDur}`
        : `Erst ${min(actual.enduranceSec)} von ${t.enduranceMin} min${planned.enduranceSec ? `, geplant sind noch ${min(planned.enduranceSec)} min` : ", diese Woche ist nichts mehr geplant"}. Es fehlen ${missing} min.${noDur}`,
    });
  }
  const easy = easyPercent(all);
  if (easy !== null && all.enduranceSec >= EASY_MIN_SECONDS && easy < t.easyShare) {
    add({
      key: "hard-high", tone: "over", weight: 100 + (t.easyShare - easy), planValue: easyPercent(tpl), title: "Zu viel hart",
      text: plan
        ? `Nur ${easy} % der Ausdauer sind locker (Zone 1–2), Richtwert mindestens ${t.easyShare} %. Plane mehr Einheiten in Zone 2.`
        : `Nur ${easy} % locker (Zone 1–2), Richtwert mindestens ${t.easyShare} %. Mach die nächste Einheit ruhig in Zone 2.`,
    });
  }

  /* Kraft */
  if (all.strength < t.strengthMin) {
    add({
      key: "strength-low", tone: "under", weight: 60 + (t.strengthMin - all.strength) * 10, planValue: tpl.strength, title: "Wenig Krafttraining",
      text: plan
        ? `Die Musterwoche hat ${all.strength}× Kraft, Richtwert ${t.strengthMin}–${t.strengthMax}×.`
        : `Erst ${actual.strength} von mindestens ${t.strengthMin} Krafteinheiten${planned.strength ? `, geplant ${planned.strength === 1 ? "ist" : "sind"} noch ${planned.strength}` : ", diese Woche ist keine mehr geplant"}.`,
    });
  }
  if (done.strength > t.strengthMax) {
    add({
      key: "strength-high", tone: "over", weight: 100 + (done.strength - t.strengthMax) * 10, planValue: tpl.strength, title: "Viel Krafttraining",
      text: plan
        ? `Die Musterwoche hat ${done.strength}× Kraft, Richtwert bis ${t.strengthMax}×.`
        : `Schon ${done.strength} Krafteinheiten, Richtwert bis ${t.strengthMax}. Gönn deinen Muskeln Erholung.`,
    });
  }

  // Wer gar kein Krafttraining macht, bekommt einen Hinweis dazu statt sechs zu den Muskelgruppen
  const noStrength = all.strength === 0 && COACH_GROUPS.every((g) => all.sets[g] === 0);
  for (const g of COACH_GROUPS) {
    const [lo, hi] = setRange(t, g);
    if (!noStrength && lo > 0 && all.sets[g] < lo) {
      add({
        key: `sets-low:${g}`, tone: "under", weight: 40 + (isBigGroup(g) ? 20 : 0) + short(lo, all.sets[g]) / 4, planValue: tpl.sets[g], title: `${g} ${PLURAL.includes(g) ? "kommen" : "kommt"} zu kurz`,
        text: plan
          ? `Die Musterwoche hat ${satz(all.sets[g])} ${g}, Richtwert ${lo}–${hi}.`
          : `Erst ${actual.sets[g]} von mindestens ${sets(lo)}${planned.sets[g] ? `, geplant sind noch ${planned.sets[g]}` : ", diese Woche ist dafür nichts mehr geplant"}.`,
      });
    }
    if (done.sets[g] > hi) {
      add({
        key: `sets-high:${g}`, tone: "over", weight: 100 + above(done.sets[g], hi) / 2, planValue: tpl.sets[g], title: `Viel ${g}`,
        text: plan
          ? `Die Musterwoche hat ${satz(done.sets[g])} ${g}, Richtwert bis ${hi}. Mehr bringt kaum etwas, die Erholung leidet.`
          : `Schon ${satz(done.sets[g])}, Richtwert bis ${hi}. Mehr bringt kaum etwas, die Erholung leidet.`,
      });
    }
  }

  /* Gleichgewicht Ziehen/Drücken */
  const push = all.sets.Brust + all.sets.Schultern;
  // Kommt Rücken ohnehin zu kurz, reicht dieser Hinweis
  if (push >= PULL_MIN_PUSH && all.sets["Rücken"] < push * PULL_RATIO && !hints.some((h) => h.key === "sets-low:Rücken")) {
    const need = Math.ceil(push * PULL_RATIO);
    add({
      key: "balance-pull", tone: "under", weight: 70, planValue: tpl.sets["Rücken"] * 1000 + tpl.sets.Brust + tpl.sets.Schultern, title: "Mehr Rücken",
      text: `${plan ? "In der Musterwoche: " : ""}Rücken ${satz(all.sets["Rücken"])}, Brust und Schultern ${push}. Zieh mindestens 70 % so viel, wie du drückst (${satz(need)}).`,
    });
  }

  /* Ruhetage */
  if (input.restDays < t.restDaysMin) {
    add({
      key: "rest-low", tone: "over", weight: 120, planValue: input.template.restDays, title: input.restDays === 0 ? "Kein Ruhetag" : "Wenig Ruhetage",
      text: plan
        ? `Die Musterwoche hat ${input.restDays === 0 ? "keinen Ruhetag" : `${input.restDays} Ruhetag${input.restDays === 1 ? "" : "e"}`}, Richtwert mindestens ${t.restDaysMin}.`
        : `${input.restDays === 0 ? "Diese Woche ist jeder Tag belegt" : `Diese Woche bleiben nur ${input.restDays} Ruhetag${input.restDays === 1 ? "" : "e"}`}. Plane mindestens ${t.restDaysMin} ein, Erholung gehört zum Training.`,
    });
  }

  /* Zu schnell gesteigert */
  if (!plan && input.history.length) {
    const withEntries = input.history.filter((h) => h.enduranceSec > 0 || h.strength > 0).length;
    const avg = (f: (h: WeekTotals) => number) => input.history.reduce((s, h) => s + f(h), 0) / input.history.length;
    if (withEntries >= RAMP_MIN_WEEKS) {
      // Belastung geht vor den Minuten: Sie sieht auch, wenn die Minuten gleich bleiben, aber härter trainiert wird
      const l = avg((h) => h.load);
      const loadRamp = l >= RAMP_MIN_LOAD && actual.load > l * RAMP_FACTOR;
      if (loadRamp) {
        add({
          key: "ramp-load", tone: "over", weight: 95 + above(actual.load, l) / 10, planValue: null, title: "Belastung schnell gesteigert",
          text: `Belastung ${actual.load}, im Schnitt der letzten 4 Wochen ${Math.round(l)} (+${pct(actual.load, l)} %). Mehr als 30 % auf einmal erhöht das Verletzungsrisiko. Mach die nächsten Einheiten locker in Zone 2.`,
        });
      }
      const e = avg((h) => h.enduranceSec);
      if (!loadRamp && e >= RAMP_MIN_ENDURANCE_SEC && actual.enduranceSec > e * RAMP_FACTOR) {
        add({
          key: "ramp-endurance", tone: "over", weight: 90 + above(actual.enduranceSec, e) / 10, planValue: null, title: "Ausdauer schnell gesteigert",
          text: `${min(actual.enduranceSec)} min Ausdauer, im Schnitt der letzten 4 Wochen waren es ${min(e)} min (+${pct(actual.enduranceSec, e)} %). Mehr als 30 % auf einmal erhöht das Verletzungsrisiko.`,
        });
      }
      for (const g of COACH_GROUPS) {
        const s = avg((h) => h.sets[g]);
        if (s >= RAMP_MIN_SETS && actual.sets[g] > s * RAMP_FACTOR) {
          add({
            key: `ramp-sets:${g}`, tone: "over", weight: 80 + above(actual.sets[g], s) / 10, planValue: null, title: `${g} schnell gesteigert`,
            text: `${satz(actual.sets[g])} ${g}, im Schnitt der letzten 4 Wochen ${Math.round(s)} (+${pct(actual.sets[g], s)} %). Steigere lieber in kleineren Schritten.`,
          });
        }
      }
    }
  }

  return hints.sort((a, b) => b.weight - a.weight);
}

/** Weggetippte Hinweise ausblenden: „Diese Woche“ nur im Wochen-Check dieser Woche, „Für diesen Plan“ solange der Plan-Wert gleich ist. */
export function visibleHints(hints: Hint[], dismissed: CoachDismissal[], mode: "week" | "plan", monday: string): Hint[] {
  return hints.filter((h) => !dismissed.some((d) => d.key === h.key && (
    (mode === "week" && d.week === monday)
    || (d.planValue !== undefined && h.planValue !== null && d.planValue === h.planValue))));
}

/** Neue Liste nach dem Wegtippen; alte Einträge für dieselbe Regel und denselben Bereich werden ersetzt. */
export function dismissHint(list: CoachDismissal[], hint: Hint, scope: "week" | "plan", monday: string): CoachDismissal[] {
  const keep = list.filter((d) => !(d.key === hint.key && (scope === "week" ? d.week !== undefined : d.planValue !== undefined)));
  return [...keep, scope === "week" ? { key: hint.key, week: monday } : { key: hint.key, planValue: hint.planValue ?? 0 }];
}

/** Alte „Diese Woche“-Einträge aufräumen (älter als 8 Wochen). */
export const pruneDismissed = (list: CoachDismissal[], monday: string) =>
  list.filter((d) => d.week === undefined || d.week >= addDays(monday, -56));

/** Stand einer Kennzahl für Balken und Kurzzeile. */
export type Status = "ok" | "onTrack" | "low" | "high";
export function status(actual: number, planned: number, lo: number, hi: number | null): Status {
  if (hi !== null && actual > hi) return "high";
  if (actual >= lo) return "ok";
  return actual + planned >= lo ? "onTrack" : "low";
}

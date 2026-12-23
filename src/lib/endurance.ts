import type { Run, RunPlan, Sport, SwimStyle } from "../db/types";
import { addDays } from "./days";
import { clock, fmt, fmtMinutes, fmtPace } from "./format";
import { zoneCheck } from "./hrZones";
import { checkRun, hasNumericTarget } from "./runTarget";
import { fmtDistance, isBike, roundDistanceKm } from "./sports";
import { mondayOf } from "./weeks";

const MINUS = "−";
const signed = (n: number, text: string) => `${n > 0 ? "+" : MINUS}${text}`;

/** Jüngste frühere Einheit derselben Art und Sportart (beim Schwimmen auch desselben Stils). Intervalle nur mit Intervallen. */
export function lastComparable(
  runs: Run[],
  cur: { id?: number; date: string; sport: Sport; runPlanId: number | null; swimStyle: SwimStyle | null; intervals?: boolean },
): Run | null {
  const candidates = runs.filter((r) =>
    r.id !== cur.id && r.date <= cur.date && r.sport === cur.sport
    && (r.runPlanId ?? null) === cur.runPlanId
    && !!r.intervals === !!cur.intervals
    && (cur.sport !== "swim" || r.swimStyle === cur.swimStyle));
  candidates.sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0));
  return candidates[0] ?? null;
}

/** Einheiten für die Verlaufskurve, älteste zuerst. Nur eine Form (Intervalle bei Intervall-Zielen, sonst die der jüngsten Einheit)
 * und beim Schwimmen nur ein Stil, sonst sind die Zeiten nicht vergleichbar. */
export function historyRuns(plan: Pick<RunPlan, "sport" | "swimStyle"> & Partial<Pick<RunPlan, "targetKind">>, runs: Run[], limit = 60): Run[] {
  const list = runs
    .filter((r) => r.sport === plan.sport && r.km > 0 && r.seconds > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0));
  const byStyle = plan.sport === "swim" && plan.swimStyle ? list.filter((r) => r.swimStyle === plan.swimStyle) : list;
  const latest = byStyle[byStyle.length - 1];
  const intervals = plan.targetKind === "intervals" && byStyle.some((r) => r.intervals) ? true : !!latest?.intervals;
  return byStyle
    .filter((r) => !!r.intervals === intervals && (plan.sport !== "swim" || r.swimStyle === latest?.swimStyle))
    .slice(-limit);
}

/** Kurven einer Sportart, mit und ohne Art: je Form (Intervalle, Schwimmstil) eine, die zuletzt gemachte zuerst. */
export function sportHistory(sport: Sport, runs: Run[]): Run[][] {
  const groups = new Map<string, Run[]>();
  for (const r of runs) {
    if (r.sport !== sport) continue;
    const key = `${!!r.intervals}|${r.swimStyle}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()]
    .map((g) => historyRuns({ sport, swimStyle: null }, g))
    .filter((g) => g.length > 1)
    .sort((a, b) => b[b.length - 1].date.localeCompare(a[a.length - 1].date));
}

/** Veränderung gegenüber dem letzten Mal: Tempo in der Form der Sportart, Puls in Schlägen. */
export function compareRuns(sport: Sport, last: Run, km: number, seconds: number, avgHr: number | null): { tempo: string | null; hr: string | null } {
  let tempo: string | null = null;
  if (km > 0 && seconds > 0 && last.km > 0 && last.seconds > 0) {
    if (isBike(sport)) {
      const d = Math.round((km / (seconds / 3600) - last.km / (last.seconds / 3600)) * 10) / 10;
      tempo = d === 0 ? "gleich" : signed(d, `${fmt(Math.abs(d), 1)} km/h`);
    } else {
      const per = (k: number, s: number) => (sport === "swim" ? s / (k * 10) : s / k);
      const d = Math.round(per(km, seconds) - per(last.km, last.seconds));
      tempo = d === 0 ? "gleich" : signed(d, `${fmtPace(Math.abs(d))} ${sport === "swim" ? "/100 m" : "/km"}`);
    }
  }
  let hr: string | null = null;
  if (avgHr !== null && last.avgHr !== null) {
    const d = avgHr - last.avgHr;
    hr = d === 0 ? "gleich" : signed(d, `${Math.abs(d)} Schläge`);
  }
  return { tempo, hr };
}

const roundTarget = (plan: Pick<RunPlan, "sport" | "targetKind">, v: number) =>
  plan.targetKind === "duration" ? Math.round(v / 60) * 60 : roundDistanceKm(plan.sport, v);

/** Neues Ziel nach einer Einheit, oder null. Ziel erreicht, Puls nicht über der Zone, diese Woche noch nicht gesteigert, unter der Obergrenze. */
export function nextTarget(
  plan: RunPlan,
  run: Pick<Run, "km" | "seconds" | "date">,
  zone: "in" | "high" | "low" | null,
): { targetValue: number; lastIncreaseOn: string; previousTarget: number } | null {
  if (!plan.incrementType || !plan.incrementValue || plan.targetCap === null || plan.targetKind === "none" || plan.targetKind === "intervals") return null;
  if (zone === "high" || !checkRun(plan, run.km, run.seconds).reached) return null;
  // Nur eine Steigerung pro Kalenderwoche; nachgetragene Einheiten aus früheren Wochen steigern nicht nachträglich
  if (plan.lastIncreaseOn && mondayOf(run.date) <= mondayOf(plan.lastIncreaseOn)) return null;
  const raw = plan.incrementType === "percent" ? plan.targetValue * (1 + plan.incrementValue / 100) : plan.targetValue + plan.incrementValue;
  // Mindestens eine Rundungseinheit, sonst bleibt ein kleiner Prozent-Schritt für immer hängen
  const unit = plan.targetKind === "duration" ? 60 : plan.sport === "swim" ? 0.025 : 0.1;
  const next = Math.min(Math.max(roundTarget(plan, raw), roundTarget(plan, plan.targetValue + unit)), plan.targetCap);
  return next > plan.targetValue ? { targetValue: next, lastIncreaseOn: run.date, previousTarget: plan.targetValue } : null;
}

/** Anderes Ziel oder andere Sportart: Die letzte Steigerung passt nicht mehr dazu. */
export const progressionReset = (old: Pick<RunPlan, "targetKind" | "sport">, next: Pick<RunPlan, "targetKind" | "sport">): Partial<RunPlan> =>
  old.targetKind !== next.targetKind || old.sport !== next.sport ? { lastIncreaseOn: null, previousTarget: null } : {};

/** Nach einer Steigerung, bis zur nächsten Einheit der Art: „letztes Mal 45 min geschafft“. */
export function raisedHint(plan: RunPlan, runsOfPlan: Pick<Run, "date">[]): string | null {
  const prev = plan.previousTarget;
  if (!hasNumericTarget(plan.targetKind) || prev == null || !plan.lastIncreaseOn || runsOfPlan.some((r) => r.date > plan.lastIncreaseOn!)) return null;
  return `letztes Mal ${plan.targetKind === "duration" ? fmtMinutes(prev) : fmtDistance(plan.sport, prev)} geschafft`;
}

const HEADROOM = 5;      // Schläge Luft bis zur Zonen-Obergrenze für "mehr"
const STEP = 0.03;       // ±3 %

/** Dauer- oder freies Ziel: km in durationSec. Distanzziel: Zeit (seconds) für km. */
export type Guidance = { kind: "more" | "same" | "less"; km: number; durationSec: number } | { kind: "more" | "same" | "less"; seconds: number; km: number };

/** Orientierung bei Arten mit Zone aus der letzten Einheit mit Puls. Die Zone geht vor, das hier ist nur ein Hinweis. */
export function guidance(plan: RunPlan, last: Run | null): Guidance | null {
  if (plan.targetKind === "intervals" || !plan.hrZone || !last || last.avgHr === null || last.hrZoneMax === null || !(last.km > 0) || !(last.seconds > 0)) return null;
  const room = last.hrZoneMax - last.avgHr;
  const kind = room >= HEADROOM ? "more" : room >= 0 ? "same" : "less";
  const f = kind === "more" ? 1 + STEP : kind === "less" ? 1 - STEP : 1;
  if (plan.targetKind === "distance") {
    const seconds = (last.seconds / last.km) * plan.targetValue;
    // Mehr Luft heißt schneller: Zeit −3 %, zu hoch: +3 %
    return { kind, seconds: Math.round(seconds * (2 - f)), km: plan.targetValue };
  }
  const durationSec = plan.targetKind === "duration" ? plan.targetValue : last.seconds;
  return { kind, km: roundDistanceKm(plan.sport, (last.km / last.seconds) * durationSec * f), durationSec };
}

/** Orientierung als Satz für Formular und Heute-Karte. */
export function describeGuidance(sport: Sport, g: Guidance, last: Run): string {
  const dist = fmtDistance(sport, g.km);
  const hr = `Ø ${last.avgHr}, Zone bis ${last.hrZoneMax}`;
  if ("seconds" in g) {
    const t = clock(g.seconds);
    if (g.kind === "more") return `Du hattest Luft: ${dist} sind in etwa ${t} drin (letztes Mal ${hr}).`;
    if (g.kind === "same") return `Gleiches Tempo wie letztes Mal: ${dist} in etwa ${t}.`;
    return `Letztes Mal zu hoch, heute etwas langsamer: ${dist} in etwa ${t}.`;
  }
  const min = fmtMinutes(g.durationSec);
  if (g.kind === "more") return `Du hattest Luft: in ${min} sind etwa ${dist} drin (letztes Mal ${fmtDistance(sport, last.km)} bei ${hr}).`;
  if (g.kind === "same") return `Gleiches Tempo wie letztes Mal: etwa ${dist} in ${min}.`;
  return `Letztes Mal zu hoch, heute etwas langsamer: etwa ${dist} in ${min}.`;
}

/** Tempo (s/km) in der Zone: Schnitt der letzten 3 gegen 3 Einheiten von mindestens 4 Wochen davor. */
export function zoneProgress(runs: Run[]): { before: number; now: number } | null {
  const inZone = runs
    .filter((r) => r.avgHr !== null && r.hrZoneMin !== null && r.hrZoneMax !== null && r.km > 0 && r.seconds > 0
      && zoneCheck(r.avgHr, r.hrZoneMin, r.hrZoneMax) === "in")
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!inZone.length) return null;
  const recent = inZone.slice(-3);
  const cutoff = addDays(inZone[inZone.length - 1].date, -28);
  const older = inZone.filter((r) => r.date <= cutoff).slice(-3);
  if (!older.length) return null;
  const avg = (xs: Run[]) => Math.round(xs.reduce((t, r) => t + r.seconds / r.km, 0) / xs.length);
  return { before: avg(older), now: avg(recent) };
}

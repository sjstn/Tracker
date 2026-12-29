import type { Run, Sport } from "../db/types";
import { addDays, daysBetween } from "./days";
import { isBike } from "./sports";

/* Verlauf von Tempo und Puls übersichtlich machen: unplausible Einheiten raus, Zeitraum, Trendlinie, Lücken. */

export type TrendRange = "3m" | "1y" | "all";
export const TREND_RANGES: [TrendRange, string][] = [["3m", "3 Monate"], ["1y", "1 Jahr"], ["all", "Alles"]];
const RANGE_DAYS: Record<TrendRange, number | null> = { "3m": 91, "1y": 365, all: null };

/** Ab diesem Abstand wird die Trendlinie unterbrochen: eine Pause ist keine Entwicklung. */
export const GAP_DAYS = 21;
/** Trend = Mittel der Einheiten in diesem Zeitfenster bis zum jeweiligen Tag. */
export const TREND_DAYS = 28;

/** Sekunden pro km, in denen eine Einheit dieser Sportart überhaupt möglich ist. */
const LIMITS: Record<"run" | "bike" | "swim", [number, number]> = {
  run: [150, 900], // 2:30 bis 15:00 /km
  bike: [3600 / 70, 3600 / 5], // 70 bis 5 km/h
  swim: [500, 3000], // 0:50 bis 5:00 /100 m
};
const kind = (s: Sport) => (isBike(s) ? "bike" : s === "swim" ? "swim" : "run");

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Einheiten mit verlässlichem Tempo. Raus fällt, was für die Sportart nicht geht (z. B. Laufband ohne richtige Distanz),
 * und ab fünf Einheiten, was mehr als doppelt so langsam oder fast doppelt so schnell ist wie üblich.
 */
export function plausibleRuns(sport: Sport, runs: Run[]): { kept: Run[]; dropped: Run[] } {
  const [lo, hi] = LIMITS[kind(sport)];
  const pace = (r: Run) => r.seconds / r.km;
  const possible = runs.filter((r) => r.km > 0 && r.seconds > 0 && pace(r) >= lo && pace(r) <= hi);
  const med = possible.length >= 5 ? median(possible.map(pace)) : null;
  const kept = med === null ? possible : possible.filter((r) => pace(r) <= med * 2 && pace(r) >= med * 0.55);
  return { kept, dropped: runs.filter((r) => !kept.includes(r)) };
}

/** Einheiten im gewählten Zeitraum bis heute. */
export function inRange<T extends { date: string }>(items: T[], range: TrendRange, today: string): T[] {
  const days = RANGE_DAYS[range];
  if (days === null) return items;
  const from = addDays(today, -days + 1);
  return items.filter((x) => x.date >= from);
}

/** Gleitendes Mittel: je Punkt der Durchschnitt aller Werte der letzten TREND_DAYS Tage; null bleibt null. */
export function trendValues(points: { date: string; value: number | null }[], days = TREND_DAYS): (number | null)[] {
  return points.map((p, i) => {
    if (p.value === null) return null;
    const from = addDays(p.date, -days + 1);
    const window = points.slice(0, i + 1).filter((q) => q.value !== null && q.date >= from).map((q) => q.value!);
    return window.reduce((t, v) => t + v, 0) / window.length;
  });
}

/** Zusammenhängende Abschnitte (Index-Bereiche); getrennt, wo zwischen zwei Einheiten mehr als GAP_DAYS liegen. */
export function segments(dates: string[], gap = GAP_DAYS): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  for (let i = 1; i <= dates.length; i++) {
    if (i === dates.length || daysBetween(dates[i - 1], dates[i]) > gap) {
      out.push([start, i - 1]);
      start = i;
    }
  }
  return dates.length ? out : [];
}

/* ---------- Effizienz: Tempo bei gleichem Puls ---------- */

/** Nur Einheiten mit Ø-Puls so nah am Bezugspuls: Die Umrechnung ist nur in der Nähe verlässlich. */
export const EFFICIENCY_SPAN = 15;
const EFFICIENCY_MIN = 3;

/**
 * Tempo, umgerechnet auf einen festen Puls (Effizienz-Faktor: Tempo × Puls ÷ Bezugspuls). Bezugspuls ist der typische
 * Ø-Puls, auf 5 gerundet. Wird das Tempo bei gleichem Puls schneller, wächst die Ausdauer, auch wenn die Läufe verschieden sind.
 * Ergebnis je Einheit in Sekunden pro km, null ohne Puls oder zu weit weg; null insgesamt bei weniger als drei Werten.
 */
export function efficiency(runs: Pick<Run, "km" | "seconds" | "avgHr">[]): { ref: number; values: (number | null)[] } | null {
  const hrs = runs.map((r) => r.avgHr).filter((h): h is number => h !== null && h > 0);
  if (hrs.length < EFFICIENCY_MIN) return null;
  const ref = Math.round(median(hrs) / 5) * 5;
  const values = runs.map((r) => (r.avgHr && Math.abs(r.avgHr - ref) <= EFFICIENCY_SPAN && r.km > 0 && r.seconds > 0
    ? (r.seconds / r.km) * (r.avgHr / ref) : null));
  return values.filter((v) => v !== null).length >= EFFICIENCY_MIN ? { ref, values } : null;
}

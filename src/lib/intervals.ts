import type { Interval, PlannedInterval, Sport } from "../db/types";
import { clock, fmt, fmtInput, num } from "./format";
import { isBike, tempo } from "./sports";

/** Eine Einheit als Formulartext. Distanz in Metern, beim Rad in km. */
export interface IntervalRow { dist: string; min: string; sec: string }
export type IntervalBy = "distance" | "duration";

export const blankRow = (): IntervalRow => ({ dist: "", min: "", sec: "" });
export const intervalUnit = (sport: Sport) => (isBike(sport) ? "km" : "m");

const round3 = (km: number) => Math.round(km * 1000) / 1000;
export const rowSeconds = (r: Pick<IntervalRow, "min" | "sec">) => Math.round((num(r.min) || 0) * 60 + (num(r.sec) || 0));
export function rowKm(sport: Sport, r: Pick<IntervalRow, "dist">): number {
  if (isBike(sport)) return round3(num(r.dist) || 0);
  // "1.000" m ist ein Tausenderpunkt, kein Komma
  const text = /^\d{1,3}([.,]\d{3})+$/.test(r.dist) ? r.dist.replace(/[.,]/g, "") : r.dist;
  return round3((num(text) || 0) / 1000);
}

const timeFields = (seconds: number | null) => ({
  min: seconds !== null && seconds >= 60 ? String(Math.floor(seconds / 60)) : "",
  sec: seconds !== null && seconds % 60 ? String(seconds % 60) : "",
});
export const pauseToRow = timeFields;
export const pauseFromRow = (r: Pick<IntervalRow, "min" | "sec">) => rowSeconds(r) || null;

/** Neue Einheit unten anfügen; das vorgegebene Feld kommt von der letzten Einheit. */
export function addRow(rows: IntervalRow[], by: IntervalBy): IntervalRow[] {
  const last = rows[rows.length - 1];
  if (!last) return [blankRow()];
  return [...rows, by === "distance" ? { ...blankRow(), dist: last.dist } : { ...last, dist: "" }];
}

export const isBlankRow = (r: IntervalRow) => !r.dist && !r.min && !r.sec;
const isComplete = (sport: Sport, r: IntervalRow) => rowKm(sport, r) > 0 && rowSeconds(r) > 0;

export const completeIntervals = (sport: Sport, rows: IntervalRow[]): Interval[] =>
  rows.filter((r) => isComplete(sport, r)).map((r) => ({ km: rowKm(sport, r), seconds: rowSeconds(r) }));

/** Angefangene Einheiten, denen Distanz oder Zeit fehlt. Ganz leere zählen nicht. */
export const incompleteRows = (sport: Sport, rows: IntervalRow[]) =>
  rows.filter((r) => !isComplete(sport, r) && (rowKm(sport, r) > 0 || rowSeconds(r) > 0)).length;

export const sumIntervals = (list: Interval[]) => ({
  km: round3(list.reduce((t, i) => t + i.km, 0)),
  seconds: list.reduce((t, i) => t + i.seconds, 0),
});

export function rowTempo(sport: Sport, r: IntervalRow): string | null {
  const t = tempo(sport, rowKm(sport, r), rowSeconds(r));
  return t && `${t.value} ${t.unit}`;
}

export const rowsFromIntervals = (sport: Sport, list: PlannedInterval[]): IntervalRow[] =>
  list.map((i) => ({ dist: i.km === null ? "" : isBike(sport) ? fmtInput(i.km) : String(Math.round(i.km * 1000)), ...timeFields(i.seconds) }));

/** Geplante Einheiten nach Distanz oder Zeit; null, wenn keine da ist oder ein Wert fehlt. */
export function plannedFromRows(sport: Sport, rows: IntervalRow[], by: IntervalBy): PlannedInterval[] | null {
  const list = rows.map((r): PlannedInterval => (by === "distance" ? { km: rowKm(sport, r), seconds: null } : { km: null, seconds: rowSeconds(r) }));
  return list.length && list.every((i) => (i.km ?? i.seconds ?? 0) > 0) ? list : null;
}

export const plannedBy = (list: PlannedInterval[] | null): IntervalBy => (list?.length && list[0].km === null ? "duration" : "distance");

const label = (sport: Sport, i: PlannedInterval) =>
  i.km === null ? `${clock(i.seconds ?? 0)} min`
    : isBike(sport) ? `${fmt(i.km, 3)} km` : `${Math.round(i.km * 1000).toLocaleString("de-DE")} m`;

/** "6 × 800 m, 2:00 Pause" oder "400 m + 800 m + 400 m". */
export function describeIntervals(sport: Sport, list: PlannedInterval[], pauseSeconds: number | null): string {
  const groups: { text: string; n: number }[] = [];
  for (const i of list) {
    const text = label(sport, i), last = groups[groups.length - 1];
    if (last?.text === text) last.n++;
    else groups.push({ text, n: 1 });
  }
  return groups.map((g) => (g.n > 1 ? `${g.n} × ${g.text}` : g.text)).join(" + ") + (pauseSeconds ? `, ${clock(pauseSeconds)} Pause` : "");
}

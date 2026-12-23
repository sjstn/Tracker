import type { Sport } from "../db/types";
import { SPORTS } from "./sports";

type Entry = { kind: "gym" } | { kind: "run"; sport: Sport } | { kind: "skipped" };
const keyOf = (e: Entry): string => (e.kind === "run" ? e.sport : e.kind);

/** Filter für die Einheiten: nur, was es gibt. Leer, wenn es nichts zu unterscheiden gibt. */
export function historyFilters(items: readonly Entry[]): [string, string][] {
  const there = new Set(items.map(keyOf));
  const options = [["gym", "Kraft"] as [string, string], ...SPORTS.map((s) => [s.id, s.label] as [string, string])].filter(([k]) => there.has(k));
  return options.length > 1 ? [["", "Alle"], ...options] : [];
}

/** Ein Filter ohne Treffer gilt als "Alle", damit nie eine leere Seite ohne Ausweg entsteht. */
export function filterHistory<T extends Entry>(items: readonly T[], filter: string): T[] {
  const hits = filter && filter !== "skipped" ? items.filter((i) => keyOf(i) === filter) : [];
  return hits.length ? hits : [...items];
}

/** Die eine Sportart, die gerade zu sehen ist, sonst null. Ausgelassenes zählt nicht. */
export function shownSport(items: readonly Entry[]): Sport | null {
  const done = items.filter((i) => i.kind !== "skipped");
  const first = done[0];
  return first?.kind === "run" && done.every((i) => keyOf(i) === first.sport) ? first.sport : null;
}

/** Trainierte Übungen nach letztem Training, alle anderen nach Namen. */
export function splitExercises<T extends { id?: number; name: string }>(list: readonly T[], lastTrained: ReadonlyMap<number, string>): { trained: T[]; rest: T[] } {
  const last = (e: T) => lastTrained.get(e.id!) ?? "";
  const sorted = [...list].sort((a, b) => last(b).localeCompare(last(a)) || a.name.localeCompare(b.name, "de"));
  return { trained: sorted.filter((e) => last(e)), rest: sorted.filter((e) => !last(e)) };
}

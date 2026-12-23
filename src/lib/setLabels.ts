/** "A" für Aufwärmsätze, Arbeitssätze zählen ab 1. */
export function setLabels(sets: readonly { isWarmup: boolean }[]): string[] {
  let working = 0;
  return sets.map((s) => (s.isWarmup ? "A" : String(++working)));
}

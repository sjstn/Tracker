import { addDays, weekdayIndex } from "./days";
import { parseDay } from "./format";

/** Montag der Woche, in der `iso` liegt. */
export const mondayOf = (iso: string) => addDays(iso, -weekdayIndex(iso));

/** Montage aller Wochen von der Woche des ersten Eintrags bis zur nächsten Woche. */
export function weekRange(earliest: string | null, today: string): string[] {
  const start = mondayOf(earliest && earliest < today ? earliest : today);
  const last = addDays(mondayOf(today), 7);
  const out: string[] = [];
  for (let m = start; m <= last; m = addDays(m, 7)) out.push(m);
  return out;
}

// Feste Kürzel: toLocaleDateString liefert je nach Umgebung "Dez" oder "Dez."
export const MONTHS = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."];
const month = (iso: string) => MONTHS[parseDay(iso).getMonth()];
const dayNum = (iso: string) => parseDay(iso).getDate();

/** "Diese Woche", "Letzte Woche", "Nächste Woche", sonst der Zeitraum. */
export function weekLabel(monday: string, today: string): string {
  const diff = Math.round((parseDay(monday).getTime() - parseDay(mondayOf(today)).getTime()) / (7 * 86_400_000));
  if (diff === 0) return "Diese Woche";
  if (diff === -1) return "Letzte Woche";
  if (diff === 1) return "Nächste Woche";
  const sunday = addDays(monday, 6);
  if (month(monday) === month(sunday)) return `${dayNum(monday)}.–${dayNum(sunday)}. ${month(sunday)}`;
  return `${dayNum(monday)}. ${month(monday)} – ${dayNum(sunday)}. ${month(sunday)}`;
}

import type { Sport, SwimStyle } from "../db/types";
import { daysBetween } from "./days";
import type { IntervalRow } from "./intervals";

/** Zwischenstand eines neuen Intervall-Eintrags, übersteht das Schließen der App. */
export interface RunDraft {
  date: string;
  /** Termin beim Speichern; wird er verschoben, zieht ein nicht selbst geändertes Datum mit */
  plannedDate: string | null;
  sport: Sport;
  planId: number | null;
  swimStyle: SwimStyle | null;
  rows: IntervalRow[];
  pause: { min: string; sec: string };
  hr: string;
  note: string;
}

const KEY = "run-drafts";
const FREE = "frei"; // Eintrag ohne Termin
const KEEP_DAYS = 14;
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Saved = Record<string, { day: string; draft: RunDraft }>;

const browserStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function read(store: Store | null): Saved {
  try {
    const v = JSON.parse(store?.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch { return {}; }
}
function write(saved: Saved, store: Store | null) {
  try { store?.setItem(KEY, JSON.stringify(saved)); } catch { /* voller oder gesperrter Speicher: dann ohne Zwischenstand */ }
}

const PLAN = "art-";
/** Schlüssel eines Zwischenstands: Termin, sonst Ausdauer-Art, sonst frei. */
export const runDraftKey = (itemId?: string, planId?: number) => itemId ?? (planId ? `${PLAN}${planId}` : undefined);

export function loadRunDraft(itemId: string | undefined, today: string, store = browserStore()): RunDraft | null {
  const s = read(store)[itemId ?? FREE];
  if (!s) return null;
  return daysBetween(s.day, today) <= (itemId && !itemId.startsWith(PLAN) ? KEEP_DAYS : 1) ? s.draft : null;
}

export function saveRunDraft(itemId: string | undefined, draft: RunDraft, today: string, store = browserStore()) {
  const kept = Object.entries(read(store)).filter(([, s]) => daysBetween(s.day, today) <= KEEP_DAYS);
  write({ ...Object.fromEntries(kept), [itemId ?? FREE]: { day: today, draft } }, store);
}

export function clearRunDraft(itemId: string | undefined, store = browserStore()) {
  const saved = read(store);
  delete saved[itemId ?? FREE];
  write(saved, store);
}
export function clearAllRunDrafts(store = browserStore()) {
  try { store?.removeItem(KEY); } catch { /* nichts zu löschen */ }
}

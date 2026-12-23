import type { Settings } from "../db/types";
import { daysBetween } from "./days";

const REMIND_AFTER_DAYS = 30;
const SNOOZE_DAYS = 7;
/** Ohne jede Sicherung erst erinnern, wenn es etwas zu verlieren gibt. */
const MIN_ENTRIES = 3;

/** Erinnerungstext für die Startseite, oder null. entries = Trainings + Ausdauer-Einheiten. */
export function backupReminder(s: Pick<Settings, "lastBackupOn" | "backupSnoozedOn">, entries: number, today: string): string | null {
  if (entries === 0) return null;
  if (s.backupSnoozedOn && daysBetween(s.backupSnoozedOn, today) < SNOOZE_DAYS) return null;
  if (!s.lastBackupOn) return entries >= MIN_ENTRIES ? "Du hast noch keine Sicherung." : null;
  const days = daysBetween(s.lastBackupOn, today);
  return days >= REMIND_AFTER_DAYS ? `Deine letzte Sicherung war vor ${days} Tagen.` : null;
}

export function backupAge(lastBackupOn: string | null, today: string): string {
  if (!lastBackupOn) return "noch keine";
  const days = daysBetween(lastBackupOn, today);
  return days <= 0 ? "heute" : days === 1 ? "gestern" : `vor ${days} Tagen`;
}

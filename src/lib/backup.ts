import type { Settings } from "../db/types";
import { daysBetween } from "./days";

const REMIND_AFTER_DAYS = 30;
const SNOOZE_DAYS = 7;
/** Ohne jede Sicherung erst erinnern, wenn es etwas zu verlieren gibt. */
const MIN_ENTRIES = 3;

/** Erinnerungstext für die Startseite, oder null. entries = Trainings + Ausdauer-Einheiten. */
export function backupReminder(s: Pick<Settings, "lastBackupOn" | "backupSnoozedOn">, entries: number, today: string): string | null {
  if (entries === 0) return null;
  if (s.backupSnoozedOn && s.backupSnoozedOn <= today && daysBetween(s.backupSnoozedOn, today) < SNOOZE_DAYS) return null;
  if (!s.lastBackupOn) return entries >= MIN_ENTRIES ? "Du hast noch keine Sicherung." : null;
  const days = daysBetween(s.lastBackupOn, today);
  // Die Uhr war beim Sichern verstellt
  if (days < 0) return "Wann du zuletzt gesichert hast, ist unklar.";
  return days >= REMIND_AFTER_DAYS ? `Deine letzte Sicherung war vor ${days} Tagen.` : null;
}

export function backupAge(lastBackupOn: string | null, today: string): string {
  if (!lastBackupOn) return "noch keine";
  const days = daysBetween(lastBackupOn, today);
  return days < 0 ? "unbekannt" : days === 0 ? "heute" : days === 1 ? "gestern" : `vor ${days} Tagen`;
}

/** Datei teilen, sonst herunterladen (share = null: Gerät kann nicht teilen). Nur "saved" zählt als Sicherung. */
export async function deliverFile(share: (() => Promise<void>) | null, download: () => void): Promise<"saved" | "cancelled" | "unconfirmed"> {
  if (!share) { download(); return "saved"; }
  try { await share(); return "saved"; }
  catch (e) {
    const name = (e as Error).name;
    // InvalidStateError: Das Teilen-Menü ist schon offen (Doppeltipp)
    if (name === "AbortError" || name === "InvalidStateError") return "cancelled";
    download();
    return "unconfirmed";
  }
}

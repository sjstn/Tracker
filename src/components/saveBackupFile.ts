import { exportBackup, markBackupSaved } from "../db/repo";
import { isoDate } from "../lib/format";
import { toast } from "./ui";

/** Sicherung als Datei ausgeben und den Tag merken. Abbrechen im Teilen-Menü zählt nicht als Sicherung. */
export async function saveBackupFile() {
  try {
    const json = await exportBackup();
    const name = `tracker-${isoDate()}.json`;
    const file = new File([json], name, { type: "application/json" });
    let shared = false;
    // Auf dem iPhone öffnet das Teilen-Menü, dort „In Dateien sichern“ wählen
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Trainingsdaten sichern" }); shared = true; }
      catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    if (!shared) {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    await markBackupSaved();
    toast("Sicherung gespeichert");
  } catch {
    toast("Die Sicherung konnte nicht gespeichert werden.");
  }
}

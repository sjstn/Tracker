import { exportBackup, markBackupSaved } from "../db/repo";
import { deliverFile } from "../lib/backup";
import { isoDate } from "../lib/format";
import { toast } from "./ui";

let busy = false;

/** Sicherung als Datei ausgeben und den Tag merken. Abbrechen im Teilen-Menü zählt nicht als Sicherung. */
export async function saveBackupFile() {
  if (busy) return;
  busy = true;
  try {
    const name = `tracker-${isoDate()}.json`;
    const file = new File([await exportBackup()], name, { type: "application/json" });
    const download = () => {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    // Auf dem iPhone öffnet das Teilen-Menü, dort „In Dateien sichern“ wählen
    const share = navigator.canShare?.({ files: [file] }) ? () => navigator.share({ files: [file], title: "Trainingsdaten sichern" }) : null;
    const result = await deliverFile(share, download);
    if (result === "saved") { await markBackupSaved(); toast("Sicherung gespeichert"); }
    if (result === "unconfirmed") toast("Teilen ging nicht. Prüf, ob die Datei unter „Downloads“ liegt.");
  } catch {
    toast("Die Sicherung konnte nicht gespeichert werden.");
  } finally {
    busy = false;
  }
}

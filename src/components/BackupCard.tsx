import { snoozeBackup } from "../db/repo";
import { saveBackupFile } from "./saveBackupFile";
import { Button, Card, toast } from "./ui";

/** Erinnerung auf der Startseite: Die Daten liegen nur auf diesem Gerät. */
export function BackupCard({ text }: { text: string }) {
  return (
    <Card className="mt-5 p-4">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <p className="font-semibold">Daten sichern?</p>
          <p className="mt-0.5 text-sm text-soft">{text} Deine Trainings liegen nur auf diesem Gerät. Leg die Datei z. B. in iCloud Drive ab.</p>
        </div>
        <button type="button" aria-label="Eine Woche nicht erinnern" onClick={() => snoozeBackup().catch(() => toast("Konnte nicht gespeichert werden."))}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-soft hover:bg-surface-2">✕</button>
      </div>
      <Button className="mt-3 w-full" onClick={saveBackupFile}>Sicherung speichern</Button>
    </Card>
  );
}

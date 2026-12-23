import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, type ReactNode } from "react";
import { db, DEFAULT_SETTINGS, getSettings, requestPersistence, saveSettings } from "../db/db";
import { importBackup } from "../db/repo";
import { clearPlanUndo, ensureHorizon } from "../db/schedule";
import type { Settings } from "../db/types";
import { Button, Card, Empty, Field, Header, Select, toast } from "../components/ui";
import { saveBackupFile } from "../components/saveBackupFile";
import { ACCENTS, THEMES } from "../lib/appearance";
import { backupAge } from "../lib/backup";
import { isoDate } from "../lib/format";
import { back } from "../lib/router";
import { clearAllRunDrafts } from "../lib/runDraft";
import { BufferedNumber } from "./Routines";

/** Unterseiten von „Ich“. */
export function SettingsPage({ page }: { page?: string }) {
  const settings = useLiveQuery(() => getSettings(), []);
  if (!settings) return null;
  if (page === "look") return <Page title="Darstellung"><Look settings={settings} /></Page>;
  if (page === "training") return <Page title="Trainingsregeln"><TrainingRules settings={settings} /></Page>;
  if (page === "data") return <Page title="Daten und Sicherung"><Backup /></Page>;
  return <Page title="Einstellungen"><Empty>Diese Seite gibt es nicht.</Empty></Page>;
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return <div><Header title={title} onBack={() => back("profile")} />{children}</div>;
}

function Look({ settings }: { settings: Settings }) {
  return (
    <Card className="divide-y divide-line">
      <div className="p-4">
        <span id="accent-label" className="text-sm font-medium">Akzentfarbe</span>
        <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-labelledby="accent-label">
          {ACCENTS.map(([key, label, hex]) => {
            const on = settings.accent === key;
            return (
              <button key={key} type="button" role="radio" aria-checked={on} onClick={() => saveSettings({ accent: key })}
                className={`flex flex-col items-center gap-1.5 rounded-lg py-2 ${on ? "bg-surface-2 ring-1 ring-line" : ""}`}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full text-white"
                  style={{ background: hex, boxShadow: on ? `0 0 0 2px var(--surface), 0 0 0 4px ${hex}` : undefined }}>
                  {on && <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4"><path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" clipRule="evenodd" /></svg>}
                </span>
                <span className={`text-xs font-medium ${on ? "" : "text-soft"}`}>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="p-4">
        <span id="theme-label" className="text-sm font-medium">Hell / Dunkel</span>
        <div className="mt-2 grid grid-cols-3 gap-0.5 rounded-lg bg-surface-2 p-0.5 text-sm font-medium" role="radiogroup" aria-labelledby="theme-label">
          {THEMES.map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={settings.theme === key} onClick={() => saveSettings({ theme: key })}
              className={`min-h-10 rounded-md ${settings.theme === key ? "bg-surface shadow-sm" : "text-soft"}`}>{label}</button>
          ))}
        </div>
      </div>
    </Card>
  );
}

function TrainingRules({ settings }: { settings: Settings }) {
  return (
    <>
      <p className="mb-3 text-sm text-soft">Gilt für jede Übung, solange du im Plan nichts anderes festlegst. Erreichst du in einem Satz die obere Wiederholungszahl, schlägt die App beim nächsten Mal mehr Gewicht vor.</p>
      <Card className="grid gap-3 p-4">
        <div className="flex items-center gap-2">
          <span className="w-28 shrink-0 text-sm">Wiederholungen</span>
          <BufferedNumber ariaLabel="Wiederholungen von" decimal={false} value={settings.repTargetMin} onCommit={(v) => saveSettings({ repTargetMin: v ?? DEFAULT_SETTINGS.repTargetMin })} />
          <span className="text-soft">–</span>
          <BufferedNumber ariaLabel="Wiederholungen bis" decimal={false} value={settings.repTargetMax} onCommit={(v) => saveSettings({ repTargetMax: v ?? DEFAULT_SETTINGS.repTargetMax })} />
        </div>
        <div className="flex items-center gap-2">
          <span className="w-28 shrink-0 text-sm">Steigerung</span>
          <BufferedNumber ariaLabel="Steigerung" value={settings.incrementValue} onCommit={(v) => saveSettings({ incrementValue: v ?? DEFAULT_SETTINGS.incrementValue })} />
          <div className="w-24"><Select aria-label="Art der Steigerung" value={settings.incrementType} onChange={(v) => saveSettings({ incrementType: v as Settings["incrementType"] })} options={[["fixed", "kg"], ["percent", "%"]]} /></div>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-28 shrink-0 text-sm">Aufwärmen</span>
          <BufferedNumber ariaLabel="Aufwärmwert" value={settings.warmupValue} onCommit={(v) => saveSettings({ warmupValue: v ?? DEFAULT_SETTINGS.warmupValue })} />
          <div className="flex-1"><Select aria-label="Aufwärm-Schema" value={settings.warmupScheme} onChange={(v) => saveSettings({ warmupScheme: v as Settings["warmupScheme"] })}
            options={[["percent_of_working", "% vom Arbeitsgewicht"], ["fixed_weight", "kg fest"]]} /></div>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-28 shrink-0 text-sm">Runden auf</span>
          <BufferedNumber ariaLabel="Gewichte runden auf" value={settings.weightRounding} onCommit={(v) => saveSettings({ weightRounding: v ?? DEFAULT_SETTINGS.weightRounding })} />
          <span className="text-sm text-soft">kg</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-28 shrink-0 text-sm">Satzpause</span>
          <BufferedNumber ariaLabel="Satzpause in Sekunden" decimal={false} value={settings.restSeconds} onCommit={(v) => saveSettings({ restSeconds: v ?? 0 })} />
          <span className="text-sm text-soft">Sek., 0 = aus</span>
        </div>
      </Card>
    </>
  );
}

function Backup() {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null)); }, []);
  const onPersist = async () => setPersisted(await requestPersistence());
  const stats = useLiveQuery(async () => ({ sessions: await db.sessions.count(), runs: await db.runs.count(), lastBackupOn: (await getSettings()).lastBackupOn }), []);

  const upload = async (f?: File) => {
    if (!f) return;
    if (!confirm("Die Sicherung ersetzt alle Daten auf diesem Gerät. Fortfahren?")) return;
    try { await importBackup(await f.text()); clearAllRunDrafts(); clearPlanUndo(); await ensureHorizon(); toast("Sicherung eingespielt"); }
    catch (e) { toast((e as Error).message || "Die Datei konnte nicht gelesen werden."); }
  };
  const wipe = async () => {
    if (!confirm("Wirklich alle Trainings, Pläne, Läufe und Einstellungen löschen? Das lässt sich nicht rückgängig machen.")) return;
    clearAllRunDrafts();
    await db.delete();
    location.reload();
  };

  return (
    <>
      <p className="mb-3 text-sm text-soft">
        Alles ({stats?.sessions ?? 0} Trainings, {stats?.runs ?? 0} Ausdauer-Einheiten) liegt nur auf diesem Gerät. Sichere regelmäßig eine Datei, zum Beispiel in iCloud Drive, damit ein neues Handy oder gelöschte Website-Daten nichts kosten.
      </p>
      {stats && <p className="mb-3 text-sm">Letzte Sicherung: <b className="font-semibold">{backupAge(stats.lastBackupOn, isoDate())}</b></p>}
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={saveBackupFile}>Sicherung speichern</Button>
        <label className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface px-4 text-sm font-semibold shadow-sm">
          Sicherung laden
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      {persisted === false && (
        <Field label="Speicher" className="mt-4" hint="Fügst du die App zum Home-Bildschirm hinzu, behält iOS die Daten dauerhaft.">
          <Button className="w-full" onClick={onPersist}>Daten dauerhaft speichern</Button>
        </Field>
      )}
      <Button variant="danger" className="mt-6 w-full" onClick={wipe}>Alle Daten löschen</Button>
    </>
  );
}

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, type ReactNode } from "react";
import { db, DEFAULT_SETTINGS, getSettings, requestPersistence, saveSettings } from "../db/db";
import { applyReassign, reassignPreview } from "../db/fitImport";
import { importBackup } from "../db/repo";
import { clearPlanUndo, ensureHorizon } from "../db/schedule";
import type { CoachTargets, Settings } from "../db/types";
import { coachTargets, FOCUS_TARGETS } from "../lib/coach";
import { useGarmin } from "../components/useGarmin";
import { BATCH, checkGarmin, GarminSyncError, listActivities, normalizeWorkerUrl, queueAll, saveGarmin, setGarminError } from "../lib/garminSync";
import { addDays } from "../lib/days";
import { Button, Card, Empty, Field, Header, Input, Select, toast } from "../components/ui";
import { saveBackupFile } from "../components/saveBackupFile";
import { ACCENTS, THEMES } from "../lib/appearance";
import { backupAge } from "../lib/backup";
import { isoDate } from "../lib/format";
import { back, navigate } from "../lib/router";
import { clearAllRunDrafts } from "../lib/runDraft";
import { BufferedNumber } from "./Routines";

/** Unterseiten von „Ich“. */
export function SettingsPage({ page }: { page?: string }) {
  const settings = useLiveQuery(() => getSettings(), []);
  if (!settings) return null;
  if (page === "look") return <Page title="Darstellung"><Look settings={settings} /></Page>;
  if (page === "training") return <Page title="Trainingsregeln"><TrainingRules settings={settings} /></Page>;
  if (page === "data") return <Page title="Daten und Sicherung"><Backup /></Page>;
  if (page === "garmin") return <Page title="Garmin-Sync"><GarminSettings /></Page>;
  if (page === "coach") return <Page title="Coach"><CoachSettings settings={settings} /></Page>;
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

const TARGET_ROWS: [keyof CoachTargets, string, string][] = [
  ["enduranceMin", "Ausdauer", "min pro Woche"],
  ["easyShare", "Davon locker", "% mindestens"],
  ["strengthMin", "Kraft ab", "Einheiten"],
  ["strengthMax", "Kraft bis", "Einheiten"],
  ["bigSetsMin", "Große Gruppen ab", "Sätze"],
  ["bigSetsMax", "Große Gruppen bis", "Sätze"],
  ["smallSetsMin", "Arme, Bauch ab", "Sätze"],
  ["smallSetsMax", "Arme, Bauch bis", "Sätze"],
  ["restDaysMin", "Ruhetage ab", "Tage"],
];
const FOCUS_LABEL = { gym: "Gym", hybrid: "Hybrid", cardio: "Cardio" } as const;

function CoachSettings({ settings }: { settings: Settings }) {
  const t = coachTargets(settings);
  const base = FOCUS_TARGETS[settings.focus];
  const own = Object.keys(settings.coachTargets).length > 0;
  const setTarget = (k: keyof CoachTargets, v: number | null) => {
    const pairs: [keyof CoachTargets, keyof CoachTargets][] = [["strengthMin", "strengthMax"], ["bigSetsMin", "bigSetsMax"], ["smallSetsMin", "smallSetsMax"]];
    const value = v ?? base[k];
    const pair = pairs.find((p) => p.includes(k));
    if (pair && (k === pair[0] ? value > t[pair[1]] : value < t[pair[0]])) { toast("Der untere Wert darf nicht über dem oberen liegen."); return; }
    if (value > (k === "enduranceMin" ? 3000 : k === "restDaysMin" ? 7 : 100)) { toast("Dieser Wert ist zu hoch."); return; }
    const next = { ...settings.coachTargets };
    if (v === null || v === base[k]) delete next[k];
    else next[k] = Math.max(0, Math.round(v));
    saveSettings({ coachTargets: next });
  };
  return (
    <>
      <p className="mb-3 text-sm text-soft">Der Coach schaut auf deine Woche und deine Musterwoche und sagt, wenn etwas zu viel wird oder zu kurz kommt. Jeden Hinweis kannst du wegtippen.</p>
      <Card className="flex items-center justify-between gap-3 p-4">
        <span className="text-sm font-medium">Coach anzeigen</span>
        <button type="button" role="switch" aria-checked={settings.coachEnabled} onClick={() => saveSettings({ coachEnabled: !settings.coachEnabled })}
          className={`relative h-7 w-12 rounded-full transition ${settings.coachEnabled ? "bg-plate" : "bg-line"}`}>
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${settings.coachEnabled ? "left-[1.375rem]" : "left-0.5"}`} />
        </button>
      </Card>

      <h2 className="mt-6 mb-2 text-base font-semibold">Richtwerte pro Woche</h2>
      <p className="mb-3 text-sm text-soft">Vorbelegt für deinen Fokus „{FOCUS_LABEL[settings.focus]}“. Große Gruppen sind Brust, Rücken, Beine und Schultern; gezählt werden Arbeitssätze.</p>
      <Card className="grid gap-3 p-4">
        {TARGET_ROWS.map(([k, label, unit]) => (
          <div key={k} className="flex items-center gap-2">
            <span className="w-36 shrink-0 text-sm">{label}</span>
            <BufferedNumber ariaLabel={`${label} (${unit})`} decimal={false} value={t[k]} onCommit={(v) => setTarget(k, v)} />
            <span className="text-sm text-soft">{unit}</span>
          </div>
        ))}
      </Card>
      {own && <Button className="mt-3 w-full" onClick={() => saveSettings({ coachTargets: {} })}>Auf Standard für „{FOCUS_LABEL[settings.focus]}“ zurücksetzen</Button>}

      {settings.coachDismissed.length > 0 && (
        <Button className="mt-3 w-full" onClick={() => { saveSettings({ coachDismissed: [] }); toast("Hinweise werden wieder gezeigt"); }}>
          Ausgeblendete Hinweise wieder zeigen ({settings.coachDismissed.length})
        </Button>
      )}
    </>
  );
}

function GarminSettings() {
  const { config, error } = useGarmin();
  const today = isoDate();
  const [url, setUrl] = useState(config?.url ?? "");
  const [token, setToken] = useState("");
  const [since, setSince] = useState(config?.since ?? addDays(today, -14));
  const [busy, setBusy] = useState(false);
  const [listed, setListed] = useState<number | null>(null);

  // Importierte Läufe ohne berechnete Bestzeiten (vor dieser Funktion importiert)
  const missingBests = useLiveQuery(() => db.runs.filter((r) => r.sport === "run" && !!r.fitKey && r.km >= 1 && r.bests == null).count(), []) ?? 0;

  const fetchAll = async (bests = false) => {
    if (!confirm(bests
      ? `Die ${missingBests} Läufe noch einmal von Garmin laden, um die Bestzeiten auszurechnen? Sonst ändert sich nichts an ihnen. Es geht in Blöcken von je ${BATCH}, du kannst jederzeit unterbrechen.`
      : "Alle Aktivitäten von Garmin holen? Die App lädt die Liste und importiert dann in Blöcken von je " + BATCH + ". Schon Importiertes wird übersprungen, du kannst jederzeit unterbrechen und später weitermachen.")) return;
    setBusy(true); setListed(0);
    try {
      // Startzeiten der schon importierten Einheiten, die müssen nicht noch einmal geladen werden
      const runs = await db.runs.toArray();
      const start = (k: string | null | undefined) => k?.split("|")[0] ?? "";
      const imported = new Set(runs.map((r) => start(r.fitKey)).filter(Boolean));
      const refetch = new Set(bests ? runs.filter((r) => r.sport === "run" && r.km >= 1 && r.bests == null).map((r) => start(r.fitKey)).filter(Boolean) : []);
      const n = await queueAll(imported, setListed, refetch);
      setGarminError(null);
      if (!n) { toast("Nichts Neues, alles ist schon da."); return; }
      toast(`${n} ältere ${n === 1 ? "Einheit" : "Einheiten"} gefunden`);
      navigate("import?garmin=1");
    } catch (e) {
      toast(e instanceof GarminSyncError ? e.message : "Garmin-Sync fehlgeschlagen.");
    } finally { setBusy(false); setListed(null); }
  };

  const connect = async () => {
    const u = normalizeWorkerUrl(url);
    const t = token.trim() || config?.token || "";
    if (!u) { toast("Trag die Adresse des Workers ein, z. B. https://tracker-garmin-sync.name.workers.dev"); return; }
    if (t.length < 32) { toast("Der Sync-Schlüssel ist zu kurz (mindestens 32 Zeichen)."); return; }
    setBusy(true);
    try {
      await listActivities({ url: u, token: t }, today);
      saveGarmin({ url: u, token: t, since, lastCheck: null, seen: config?.seen ?? [], pending: [], backlog: config?.backlog ?? [] });
      setGarminError(null);
      setToken("");
      const n = await checkGarmin(today);
      toast(n ? `Verbunden, ${n} neue ${n === 1 ? "Einheit" : "Einheiten"}` : "Verbunden");
    } catch (e) {
      toast(e instanceof GarminSyncError ? e.message : "Verbindung fehlgeschlagen.");
    } finally { setBusy(false); }
  };
  const checkNow = async () => {
    setBusy(true);
    try { const n = await checkGarmin(today); setGarminError(null); toast(n ? `${n} neue ${n === 1 ? "Einheit" : "Einheiten"}` : "Nichts Neues"); }
    catch (e) { const m = e instanceof GarminSyncError ? e.message : "Garmin-Sync fehlgeschlagen."; setGarminError(m); toast(m); }
    finally { setBusy(false); }
  };
  const disconnect = () => {
    if (!confirm("Garmin-Sync auf diesem Gerät trennen? Adresse und Schlüssel werden hier gelöscht.")) return;
    saveGarmin(null); setGarminError(null); setUrl(""); setToken("");
  };

  return (
    <>
      <p className="mb-3 text-sm text-soft">Holt neue Aktivitäten von Garmin Connect über deinen eigenen Cloudflare Worker. Adresse und Schlüssel bleiben nur auf diesem Gerät und kommen nicht in Sicherungsdateien. Einrichtung: siehe worker/README.md im Projekt.</p>
      {config && (
        <Card className="mb-3 p-4 text-sm">
          <p><b className="font-semibold">Verbunden</b> mit {new URL(config.url).host}</p>
          <p className="mt-1 text-soft">Zuletzt geprüft: {config.lastCheck ? new Date(config.lastCheck).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "noch nie"}{config.pending.length ? ` · ${config.pending.length} neu` : ""}</p>
          {error && <p className="mt-1 text-danger">{error}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button disabled={busy} onClick={checkNow}>Jetzt prüfen</Button>
            <Button variant="danger" onClick={disconnect}>Trennen</Button>
          </div>
        </Card>
      )}
      {config && (
        <Card className="mb-3 p-4 text-sm">
          <p className="font-semibold">Alle Aktivitäten</p>
          <p className="mt-1 text-soft">Holt deine ganze Garmin-Geschichte: Läufe, Rad und Schwimmen. Kalender, Coach und Ziele haben dann alles.</p>
          {config.backlog.length > 0 && <p className="mt-2">Noch <b className="font-semibold">{config.backlog.length}</b> {config.backlog.length === 1 ? "ältere Einheit" : "ältere Einheiten"} zu importieren.</p>}
          {listed !== null && <p className="mt-2 text-soft" aria-live="polite">Liste wird geladen … {listed} Aktivitäten</p>}
          <div className={`mt-3 grid gap-2 ${config.backlog.length ? "grid-cols-2" : ""}`}>
            {config.backlog.length > 0 && <Button variant="plate" disabled={busy} onClick={() => navigate("import?garmin=1")}>Weiter importieren</Button>}
            <Button disabled={busy} onClick={() => fetchAll()}>{config.backlog.length ? "Liste neu laden" : "Alle Aktivitäten holen"}</Button>
          </div>
          {missingBests > 0 && (
            <>
              <p className="mt-3 text-soft">{missingBests} {missingBests === 1 ? "Lauf wurde" : "Läufe wurden"} importiert, bevor die App Bestzeiten ausrechnen konnte.</p>
              <Button className="mt-2 w-full" disabled={busy} onClick={() => fetchAll(true)}>Bestzeiten nachladen</Button>
            </>
          )}
        </Card>
      )}
      <ReassignCard />
      <Card className="grid gap-3 p-4">
        <Field label="Worker-Adresse"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://tracker-garmin-sync.….workers.dev" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} /></Field>
        <Field label="Sync-Schlüssel" hint={config ? "Leer lassen, um den gespeicherten zu behalten." : "Den Schlüssel, den du beim Einrichten des Workers als SYNC_TOKEN gesetzt hast."}>
          <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        </Field>
        <Field label="Aktivitäten ab" hint="Ab diesem Tag prüft die App regelmäßig auf Neues. Ältere holst du mit „Alle Aktivitäten holen“."><Input type="date" max={today} value={since} onChange={(e) => setSince(e.target.value)} /></Field>
        <Button variant="plate" disabled={busy} onClick={connect}>{config ? "Speichern und testen" : "Verbinden"}</Button>
      </Card>
    </>
  );
}

/** Schon importierte Einheiten mit der aktuellen Zuordnung prüfen und nach Bestätigung umhängen. */
function ReassignCard() {
  const imported = useLiveQuery(() => db.runs.filter((r) => !!r.fitKey).count(), []);
  const [busy, setBusy] = useState(false);
  if (!imported) return null;
  const run = async () => {
    setBusy(true);
    try {
      const list = await reassignPreview();
      if (!list.length) { toast("Alles passt, nichts zu ändern."); return; }
      const names = new Map((await db.runPlans.toArray()).map((p) => [p.id!, p.name]));
      const label = (id: number | null) => (id === null ? "ohne Art" : names.get(id) ?? "?");
      const groups = new Map<string, number>();
      for (const x of list) { const k = `${label(x.from)} → ${label(x.to)}`; groups.set(k, (groups.get(k) ?? 0) + 1); }
      const lines = [...groups.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}× ${k}`).join("\n");
      if (!confirm(`${list.length} ${list.length === 1 ? "Einheit bekommt" : "Einheiten bekommen"} eine andere Art:\n\n${lines}\n\nÜbernehmen? Ziele und Steigerungen bleiben, wie sie sind.`)) return;
      const n = await applyReassign(list);
      toast(`${n} ${n === 1 ? "Einheit" : "Einheiten"} neu zugeordnet`);
    } finally { setBusy(false); }
  };
  return (
    <Card className="mb-3 p-4 text-sm">
      <p className="font-semibold">Zuordnung prüfen</p>
      <p className="mt-1 text-soft">Ordnet die {imported} importierten Einheiten noch einmal deinen Ausdauer-Arten zu, nach Zone und Ziel (Dauer oder Distanz). Was nirgends passt, bleibt ohne Art, damit die Verläufe sauber bleiben. Einheiten, die einen Termin erledigt haben, bleiben, wie sie sind. Vor dem Ändern siehst du die Liste.</p>
      <Button className="mt-3 w-full" disabled={busy} onClick={run}>Zuordnung prüfen</Button>
    </Card>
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
      <Button className="mt-3 w-full" onClick={() => navigate("import")}>Garmin-Dateien importieren</Button>
      {persisted === false && (
        <Field label="Speicher" className="mt-4" hint="Fügst du die App zum Home-Bildschirm hinzu, behält iOS die Daten dauerhaft.">
          <Button className="w-full" onClick={onPersist}>Daten dauerhaft speichern</Button>
        </Field>
      )}
      <Button variant="danger" className="mt-6 w-full" onClick={wipe}>Alle Daten löschen</Button>
    </>
  );
}

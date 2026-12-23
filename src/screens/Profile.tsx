import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db, getSettings, saveSettings } from "../db/db";
import type { Settings } from "../db/types";
import { Button, Card, Header, Input, NumberInput, Section, toast } from "../components/ui";
import { LineChart } from "../components/LineChart";
import { ACCENTS, THEMES } from "../lib/appearance";
import { backupAge } from "../lib/backup";
import { fmt, isoDate, niceDate, num } from "../lib/format";
import { NO_ZONES_HINT, userZones, zoneRanges } from "../lib/hrZones";
import { ageFromBirthDate, birthYearFromAge, currentAge } from "../lib/profile";
import { navigate } from "../lib/router";
import { BufferedNumber, BufferedText } from "./Routines";
import { useGoals } from "./Goals";
import { useGarmin } from "../components/useGarmin";

export function Profile() {
  const settings = useLiveQuery(() => getSettings(), []);
  const weights = useLiveQuery(() => db.bodyweight.orderBy("recordedAt").toArray(), []);
  const running = useLiveQuery(async () => !!(await db.drafts.get("current")), []);
  const goals = useGoals(isoDate());
  const { config: garminConfig } = useGarmin();
  const goalCount = goals && { open: goals.open.length, done: goals.done.length };
  const [w, setW] = useState("");

  if (!settings || !weights) return null;
  const latest = weights[weights.length - 1];
  const bmi = latest && settings.heightCm ? latest.weight / (settings.heightCm / 100) ** 2 : null;

  const addWeight = async () => {
    const n = num(w);
    if (!(n > 20 && n < 400)) { toast("Trag dein Gewicht in kg ein, z. B. 82,4."); return; }
    await db.bodyweight.add({ weight: n, recordedAt: new Date().toISOString() });
    setW("");
    toast("Gewicht gespeichert");
  };

  const link = (title: string, sub: string, open: () => void, disabled = false) => (
    <li key={title}>
      <button type="button" disabled={disabled} onClick={open} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left disabled:opacity-50">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{title}</span>
          <span className="block text-xs text-soft">{sub}</span>
        </span>
        <span aria-hidden className="text-soft">›</span>
      </button>
    </li>
  );

  return (
    <div>
      <Header title="Ich" />

      <Section title="Körpergewicht">
        <div className="flex gap-2">
          <NumberInput aria-label="Körpergewicht heute in kg" placeholder={latest ? `${fmt(latest.weight)} kg` : "kg"} value={w} onChange={setW} className="tnum" />
          <Button variant="primary" onClick={addWeight}>Eintragen</Button>
        </div>
        {latest && (
          <p className="mt-3 text-sm text-soft">
            Zuletzt <b className="font-semibold text-ink">{fmt(latest.weight)} kg</b> am {niceDate(latest.recordedAt)}
            {bmi ? `, BMI ${fmt(bmi, 1)}` : ""}
          </p>
        )}
        <Card className="mt-3 p-3"><LineChart points={weights.slice(-60).map((e) => ({ date: e.recordedAt, value: e.weight }))} unit="kg" /></Card>
        {weights.length > 0 && (
          <details className="mt-2">
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-plate-ink">Einträge bearbeiten</summary>
            <ul>
              {[...weights].reverse().slice(0, 30).map((e) => (
                <li key={e.id} className="flex items-center border-b border-line py-1.5">
                  <span className="flex-1 text-sm text-soft">{niceDate(e.recordedAt)}</span>
                  <span className="w-20 tnum">{fmt(e.weight)} kg</span>
                  <button type="button" aria-label={`Eintrag vom ${niceDate(e.recordedAt)} löschen`} className="h-10 w-10 text-soft"
                    onClick={() => db.bodyweight.delete(e.id!)}>✕</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>

      <Section title="Über dich">
        <Card className="grid gap-3 p-4">
          <BufferedText label="Name" value={settings.name ?? ""} onCommit={(v) => saveSettings({ name: v.trim().slice(0, 40) || null })} />
          <div className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-sm">Alter</span>
            <BufferedNumber ariaLabel="Alter in Jahren" decimal={false} value={currentAge(settings)} onCommit={(v) => {
              if (v !== null && (v < 10 || v > 100)) { toast("Trag ein Alter zwischen 10 und 100 ein."); return; }
              // Ein reines Alter ersetzt ein gespeichertes Geburtsdatum
              saveSettings({ birthYear: v === null ? null : birthYearFromAge(v), birthDate: null });
            }} />
            <span className="text-sm text-soft">Jahre</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-sm">oder Geburtstag</span>
            <Input type="date" aria-label="Geburtsdatum" max={isoDate()} value={settings.birthDate ?? ""} className="flex-1" onChange={(e) => {
              const v = e.target.value;
              if (!v) { saveSettings({ birthDate: null }); return; }
              const age = ageFromBirthDate(v);
              if (v > isoDate() || age < 10 || age > 100) { toast("Das Geburtsdatum passt nicht (Alter 10 bis 100)."); return; }
              saveSettings({ birthDate: v, birthYear: Number(v.slice(0, 4)) });
            }} />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-sm">Körpergröße</span>
            <BufferedNumber ariaLabel="Körpergröße in cm" value={settings.heightCm} onCommit={(v) => saveSettings({ heightCm: v })} />
            <span className="text-sm text-soft">cm</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-sm">Max-HF</span>
            <BufferedNumber ariaLabel="Maximale Herzfrequenz" decimal={false} value={settings.maxHr} onCommit={(v) => {
              if (v !== null && (v < 120 || v > 230)) { toast("Trag eine Max-HF zwischen 120 und 230 ein."); return; }
              saveSettings({ maxHr: v });
            }} />
            <span className="text-sm text-soft">Schläge/min</span>
          </div>
          <HrZones settings={settings} />
        </Card>
      </Section>

      <Section title="Ziele">
        <Card>
          <ul>{link("Meine Ziele", goalCount ? (goalCount.open ? `${goalCount.open} offen${goalCount.done ? `, ${goalCount.done} erreicht` : ""}` : "Z. B. 5 km unter 25 min oder 100 kg Bankdrücken") : "", () => navigate("goals"))}</ul>
        </Card>
      </Section>

      <Section title="Einstellungen">
        <Card>
          <ul className="divide-y divide-line">
            {link("Trainingsregeln", `${settings.repTargetMin}–${settings.repTargetMax} Wdh., Pause ${settings.restSeconds ? `${settings.restSeconds} s` : "aus"}`, () => navigate("settings/training"))}
            {link("Coach", settings.coachEnabled ? "Richtwerte für die Woche, Hinweise" : "Ausgeschaltet", () => navigate("settings/coach"))}
            {link("Darstellung", `${ACCENTS.find(([k]) => k === settings.accent)?.[1] ?? ""}, ${THEMES.find(([k]) => k === settings.theme)?.[1] ?? ""}`, () => navigate("settings/look"))}
            {link("Garmin-Sync", garminConfig ? `Verbunden${garminConfig.pending.length ? `, ${garminConfig.pending.length} neu` : ""}` : "Aktivitäten automatisch von Garmin Connect holen", () => navigate("settings/garmin"))}
            {link("Daten und Sicherung", `Letzte Sicherung: ${backupAge(settings.lastBackupOn, isoDate())}`, () => navigate("settings/data"))}
            {link("Einrichtung wiederholen", running ? "Geht, sobald das laufende Training beendet ist" : "Größe, Regeln und Woche Schritt für Schritt", () => navigate("setup"), running)}
            {link("Einführung ansehen", "Kurz erklärt: Pläne, Übungen, Woche", () => navigate("tour?from=profile"))}
          </ul>
        </Card>
      </Section>
    </div>
  );
}

/** Pulszonen: von der Uhr (letzter Garmin-Import), sonst aus der Max-HF oder dem Alter. */
function HrZones({ settings }: { settings: Settings }) {
  const zones = userZones(settings, currentAge(settings));
  const fallback = userZones({ ...settings, watchZones: null }, currentAge(settings));
  const switchLink = (label: string, zoneSource: Settings["zoneSource"]) => (
    <button type="button" className="min-h-10 text-left text-xs font-semibold text-plate-ink" onClick={() => saveSettings({ zoneSource })}>{label}</button>
  );
  if (!zones) return <p className="text-xs text-soft">{NO_ZONES_HINT}</p>;
  return (
    <div>
      <p className="text-sm font-medium">Deine Pulszonen</p>
      <ul className="mt-1.5 grid grid-cols-5 gap-1 text-center">
        {zoneRanges(zones.bounds).map((z) => (
          <li key={z.zone} className={`rounded-md py-1.5 ${z.zone === 2 ? "bg-tint text-plate-ink" : "bg-surface-2"}`}>
            <span className="block text-xs font-semibold">Zone {z.zone}</span>
            <span className="block text-xs tnum">{z.min}–{z.max}</span>
          </li>
        ))}
      </ul>
      {zones.source === "watch" && (
        <p className="mt-1.5 text-xs text-soft">Von deiner Uhr (Garmin-Aktivität vom {niceDate(zones.since!)}). Sie gelten für Arten, Coach und Import, die Max-HF oben wird dafür nicht gebraucht.</p>
      )}
      {zones.source === "watch" && fallback && switchLink("Stattdessen aus der Max-HF berechnen", "max")}
      {zones.source !== "watch" && settings.watchZones && switchLink("Zonen der Uhr verwenden", "watch")}
      {zones.source === "age" && <p className="mt-1.5 text-xs text-soft">Geschätzt aus deinem Alter (220 − Alter). Importier eine Garmin-Aktivität oder trag deine Max-HF ein, dann passen die Zonen zur Uhr.</p>}
    </div>
  );
}

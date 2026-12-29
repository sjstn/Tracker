import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { db } from "../db/db";
import { applyImport, openItemFor, prepareImport, type ImportAction, type ImportRow } from "../db/fitImport";
import type { PlanDay, RunPlan } from "../db/types";
import { Button, Card, Empty, Header, Section, Select, toast } from "../components/ui";
import { BEST_DISTANCES, type FitActivity } from "../lib/fitAnalysis";
import { collectFitFiles, expandArchive, type NamedBytes } from "../lib/fitFiles";
import { deferIds, downloadActivity, GarminSyncError, loadGarmin, markSeen, nextBatch, singleActivityError } from "../lib/garminSync";
import { clock, niceDate } from "../lib/format";
import { describeIntervals } from "../lib/intervals";
import { navigate } from "../lib/router";
import { fmtDistance, sportLabel, swimStyleLabel } from "../lib/sports";
import { useToday } from "../lib/useToday";

type Stage =
  | { kind: "pick" }
  | { kind: "reading"; done: number; total: number; left?: number }
  | { kind: "review"; rows: ImportRow[]; zones: number[] | null; planDays: PlanDay[]; skipped: [string, number][]; failed: string[]; note?: string }
  | { kind: "saving" };

/** Garmin-Dateien einlesen: einzeln, mehrere oder als ZIP. Vorschau mit erkannter Zone und Art, dann importieren.
    `garmin`: die neuen Aktivitäten direkt über den Garmin-Sync laden. */
export function FitImport({ garmin = false }: { garmin?: boolean }) {
  const today = useToday();
  const plans = useLiveQuery(() => db.runPlans.orderBy("order").toArray(), []);
  const [stage, setStage] = useState<Stage>(garmin ? { kind: "reading", done: 0, total: 0 } : { kind: "pick" });
  // Garmin-Kennungen dieses Imports; nach dem Speichern nicht mehr anbieten
  const garminIds = useRef<number[]>([]);
  // Block aus „Alle holen“: nach dem Speichern geht es mit dem nächsten weiter
  const fromBacklog = useRef(false);
  // Kennungen, die in dieser Sitzung nicht geladen werden konnten: nicht gleich noch einmal versuchen
  const failedNow = useRef(new Set<number>());

  const parse = async (fits: NamedBytes[], failed: string[], note?: string) => {
    const { parseFit } = await import("../lib/fit");
    const activities: FitActivity[] = [];
    const reasons = new Map<string, number>();
    for (let i = 0; i < fits.length; i++) {
      let r;
      try { r = parseFit(fits[i].bytes); } catch { r = { ok: false as const, reason: "Datei ist beschädigt." }; }
      if (r.ok) activities.push(r.activity);
      else reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);
      // Ab und zu Luft holen, damit die Anzeige mitläuft
      if (i % 20 === 19) { setStage({ kind: "reading", done: i + 1, total: fits.length }); await new Promise((res) => setTimeout(res)); }
    }
    const prepared = await prepareImport(activities);
    setStage({ kind: "review", ...prepared, skipped: [...reasons.entries()], failed, note });
  };

  const read = async (list: FileList | null) => {
    if (!list?.length) return;
    setStage({ kind: "reading", done: 0, total: list.length });
    try {
      const { fits, failed } = await collectFitFiles([...list]);
      if (!fits.length && !failed.length) { toast("Keine .fit-Dateien gefunden."); setStage({ kind: "pick" }); return; }
      await parse(fits, failed);
    } catch {
      toast("Die Dateien konnten nicht gelesen werden.");
      setStage({ kind: "pick" });
    }
  };

  // Neue Aktivitäten, sonst der nächste Block aus „Alle holen“. Ältere langsam laden; bremst Garmin, wird mit dem Geladenen weitergemacht.
  const loadGarmin_ = async () => {
    const c = loadGarmin();
    const batch = c ? nextBatch(c) : null;
    if (!c || !batch?.ids.length) { toast("Keine neuen Einheiten von Garmin."); setStage({ kind: "pick" }); return; }
    garminIds.current = [];
    fromBacklog.current = batch.fromBacklog;
    const left = batch.fromBacklog ? c.backlog.length : 0;
    const fits: NamedBytes[] = [];
    const failed: string[] = [];
    const failedIds: number[] = [];
    let streak = 0;
    let note: string | undefined;
    for (let i = 0; i < batch.ids.length; i++) {
      setStage({ kind: "reading", done: i, total: batch.ids.length, left: left || undefined });
      const id = batch.ids[i];
      try {
        fits.push(...await expandArchive(`${id}.zip`, await downloadActivity(c, id)));
        garminIds.current.push(id);
        streak = 0;
      } catch (e) {
        // Einzelne kaputte Datei: weiter mit den anderen; nach drei Fehlern in Folge stimmt eher etwas Grundsätzliches nicht
        const single = singleActivityError(e) && ++streak < 3;
        if (!single && e instanceof GarminSyncError) {
          deferIds(failedIds);
          if (!fits.length) { toast(e.message); setStage({ kind: "pick" }); return; }
          // Gebremst oder Worker weg: mit dem Geladenen weiter, der Rest bleibt in der Warteschlange
          note = `${e.message} Der Rest bleibt für später.`;
          break;
        }
        failed.push(`Garmin-Aktivität ${id}`);
        failedIds.push(id);
        failedNow.current.add(id);
      }
      if (batch.fromBacklog) await new Promise((res) => setTimeout(res, 300));
    }
    if (batch.fromBacklog) deferIds(failedIds);
    if (left > garminIds.current.length) note = note ?? `Block von ${garminIds.current.length} Aktivitäten. Danach geht es mit den nächsten weiter, insgesamt noch ${left}.`;
    await parse(fits, failed, note);
  };

  const started = useRef(false);
  useEffect(() => {
    if (!garmin || started.current) return;
    started.current = true;
    loadGarmin_().catch(() => { toast("Garmin-Sync fehlgeschlagen."); setStage({ kind: "pick" }); });
  }, [garmin]);

  const save = async (rows: ImportRow[]) => {
    setStage({ kind: "saving" });
    try {
      const { created, merged, patched } = await applyImport(rows, today);
      markSeen(garminIds.current);
      const done = [created && `${created} neu`, merged && `${merged} ergänzt`, patched && `${patched}× Bestzeiten nachgetragen`].filter(Boolean).join(", ") || "Nichts importiert";
      const left = garmin && fromBacklog.current && garminIds.current.length ? (loadGarmin()?.backlog ?? []).filter((id) => !failedNow.current.has(id)).length : 0;
      if (left) {
        toast(`${done}. Weiter mit den nächsten …`);
        await loadGarmin_();
        return;
      }
      toast(done);
      navigate("history", true);
    } catch {
      toast("Import fehlgeschlagen.");
      setStage({ kind: "pick" });
    }
  };

  return (
    <div>
      <Header title={garmin ? "Neu von Garmin" : "Garmin-Import"} onBack />
      {stage.kind === "pick" && <Pick onFiles={read} />}
      {stage.kind === "reading" && (
        <p className="mt-6 text-center text-sm text-soft" aria-live="polite">
          {garmin ? "Lade von Garmin" : "Lese Dateien"} … {stage.total > 1 ? `${stage.done} von ${stage.total}` : ""}
          {stage.left ? <span className="mt-1 block">Ältere Aktivitäten: noch {stage.left} insgesamt. Du kannst jederzeit zurück und später weitermachen.</span> : null}
        </p>
      )}
      {stage.kind === "saving" && <p className="mt-6 text-center text-sm text-soft">Speichere …</p>}
      {stage.kind === "review" && plans && <Review key={stage.rows.length} stage={stage} plans={plans} onSave={save} onCancel={() => setStage({ kind: "pick" })} />}
    </div>
  );
}

function Pick({ onFiles }: { onFiles: (f: FileList | null) => void }) {
  return (
    <>
      <p className="text-sm text-soft">Die App liest deine Aktivitäten aus Garmin-Dateien, erkennt Sportart, Zone und Intervalle und ordnet sie deinen Ausdauer-Arten zu. Vor dem Speichern siehst du alles noch einmal.</p>
      <label className="mt-4 flex min-h-14 cursor-pointer items-center justify-center rounded-lg bg-plate px-4 text-base font-semibold text-white shadow-sm">
        Dateien wählen
        {/* Ohne accept: iOS kennt den Dateityp .fit nicht und würde die Dateien sonst ausgrauen */}
        <input type="file" multiple className="sr-only" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
      </label>
      <p className="mt-2 text-xs text-soft">Einzelne .fit-Dateien, mehrere auf einmal oder eine ZIP-Datei.</p>
      <Section title="So kommst du an die Dateien">
        <Card className="grid gap-3 p-4 text-sm">
          <p><b className="font-semibold">Eine Aktivität:</b> In Garmin Connect im Browser die Aktivität öffnen → Zahnrad → „Original exportieren“. Die ZIP-Datei kannst du direkt wählen.</p>
          <p><b className="font-semibold">Viele auf einmal:</b> Mehrere ZIP- oder .fit-Dateien gleichzeitig markieren. Auch Garmins kompletter Datenexport geht, wenn er nicht zu groß ist.</p>
          <p><b className="font-semibold">Per Kabel:</b> Die Uhr am Computer anschließen, die Dateien liegen unter GARMIN/Activity.</p>
        </Card>
      </Section>
    </>
  );
}

function Review({ stage, plans, onSave, onCancel }: {
  stage: Extract<Stage, { kind: "review" }>; plans: RunPlan[]; onSave: (rows: ImportRow[]) => void; onCancel: () => void;
}) {
  // Neueste zuerst anzeigen, gespeichert wird in zeitlicher Reihenfolge
  const [rows, setRows] = useState(stage.rows);
  const update = (key: string, patch: Partial<ImportRow>) => setRows((rs) => rs.map((r) => (r.activity.key === key ? { ...r, ...patch } : r)));
  const setPlan = (row: ImportRow, runPlanId: number | null) => {
    const taken = new Set(rows.filter((r) => r !== row && r.action === "new" && r.planItemId).map((r) => r.planItemId!));
    update(row.activity.key, { runPlanId, planItemId: row.action === "new" ? openItemFor(stage.planDays, row.activity.date, runPlanId, taken) : null });
  };
  const count = rows.filter((r) => r.action !== "skip").length;
  const patches = rows.filter((r) => r.patch).length;
  const shown = [...rows].reverse();

  return (
    <>
      {stage.zones === null && rows.some((r) => r.activity.hr.length > 1 && !r.rec.watchZones) && (
        <Card className="mb-3 border-danger/40 p-3 text-sm">Diese Dateien enthalten keine Pulszonen der Uhr, und unter „Ich“ fehlen Alter oder Max-HF. Trag sie ein und importiere dann.</Card>
      )}
      {stage.note && <Card className="mb-3 p-3 text-sm">{stage.note}</Card>}
      <p className="text-sm text-soft">{rows.length} {rows.length === 1 ? "Aktivität" : "Aktivitäten"} gefunden. Prüf Art und Aktion, dann importieren.</p>
      {(stage.skipped.length > 0 || stage.failed.length > 0) && (
        <details className="mt-2 text-sm text-soft">
          <summary className="min-h-10 cursor-pointer py-2 font-semibold text-plate-ink">{((n) => `${n} ${n === 1 ? "Datei" : "Dateien"} übersprungen`)(stage.skipped.reduce((t, [, n]) => t + n, 0) + stage.failed.length)}</summary>
          <ul className="list-disc pl-5">
            {stage.skipped.map(([reason, n]) => <li key={reason}>{n}× {reason}</li>)}
            {stage.failed.map((f) => <li key={f}>{f}: konnte nicht gelesen werden</li>)}
          </ul>
        </details>
      )}
      {!rows.length && <Empty>Keine Ausdauer-Aktivitäten in den Dateien.</Empty>}
      <ul className="mt-3 grid gap-2">
        {shown.map((row) => <ReviewRow key={row.activity.key} row={row} plans={plans} onAction={(action) => update(row.activity.key, { action, planItemId: action === "new" ? row.match.planItemId : null })} onPlan={(id) => setPlan(row, id)} />)}
      </ul>
      <div className="sticky bottom-0 -mx-4 mt-4 grid grid-cols-[auto_1fr] gap-2 bg-bg/95 px-4 py-3 backdrop-blur">
        <Button onClick={onCancel}>Abbrechen</Button>
        <Button variant="plate" disabled={!count && !patches} onClick={() => onSave(rows)}>
          {count || !patches ? `${count} ${count === 1 ? "Einheit" : "Einheiten"} importieren` : `Bestzeiten für ${patches} ${patches === 1 ? "Lauf" : "Läufe"} übernehmen`}
        </Button>
      </div>
    </>
  );
}

const bestLabel = (km: number) => BEST_DISTANCES.find((d) => d.km === km)?.label ?? `${km} km`;

function recognizedText(row: ImportRow): string {
  const { rec, activity: a } = row;
  if (rec.intervals) return `Intervalle: ${describeIntervals(a.sport, rec.intervals, rec.pauseSeconds)}`;
  if (rec.zone) return `Zone ${rec.zone}${rec.watchZones ? " (Uhr)" : ""}${rec.easyPercent !== null ? ` · ${rec.easyPercent} % locker` : ""}`;
  return a.hr.length ? "Puls ohne Zonen" : "ohne Puls";
}

function ReviewRow({ row, plans, onAction, onPlan }: { row: ImportRow; plans: RunPlan[]; onAction: (a: ImportAction) => void; onPlan: (id: number | null) => void }) {
  const a = row.activity;
  const options: [string, string][] = [["", "Ohne Art"], ...plans.filter((p) => p.sport === a.sport).map((p) => [String(p.id), p.name] as [string, string])];
  const style = a.sport === "swim" && a.swimStyle ? ` (${swimStyleLabel(a.swimStyle)})` : "";
  const actions: [ImportAction, string][] = row.existing?.kind === "manual"
    ? [["merge", "Ergänzen"], ["new", "Neu"], ["skip", "Weglassen"]]
    : [["new", "Importieren"], ["skip", "Weglassen"]];
  return (
    <li>
      <Card className={`p-3 ${row.action === "skip" ? "opacity-60" : ""}`}>
        <div className="flex items-baseline gap-2">
          <span className="flex-1 font-semibold">{sportLabel(a.sport)}{style}, {fmtDistance(a.sport, a.km)}</span>
          <span className="text-xs text-soft">{niceDate(a.date)}</span>
        </div>
        <p className="text-xs text-soft tnum">{clock(a.seconds)}{a.avgHr ? ` · Ø ${Math.round(a.avgHr)}` : ""} · {recognizedText(row)}</p>
        {row.existing?.kind === "imported" && <p className="mt-1 text-xs text-soft">Schon importiert.{row.patch ? " Bestzeiten werden nachgetragen." : ""}</p>}
        {row.action !== "skip" && row.records.length > 0 && (
          <p className="mt-1 text-xs font-semibold text-ok">Neue Bestzeit: {row.records.map((km) => `${bestLabel(km)} ${clock(row.bests!.find((b) => b.km === km)!.seconds)}`).join(", ")}</p>
        )}
        {row.existing?.kind === "manual" && <p className="mt-1 text-xs text-soft">Am selben Tag ist schon eine ähnliche Einheit eingetragen. „Ergänzen“ übernimmt Puls, Zonen und genaue Werte in den vorhandenen Eintrag.</p>}
        {row.action !== "skip" && (
          <div className="mt-2 grid grid-cols-[1fr_auto] items-center gap-2">
            <Select aria-label="Ausdauer-Art" value={row.runPlanId === null ? "" : String(row.runPlanId)} onChange={(v) => onPlan(v ? Number(v) : null)} options={options} />
            {row.planItemId ? <span className="text-xs font-medium text-ok">erledigt Termin</span> : <span />}
          </div>
        )}
        {row.action === "new" && row.match.plannedOther && !row.planItemId && (
          <p className="mt-1 text-xs text-soft">Geplant war „{row.match.plannedOther}“. Wähl die Art, wenn es das sein sollte.</p>
        )}
        {row.existing?.kind !== "imported" && (
          <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Aktion">
            {actions.map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={row.action === k} onClick={() => onAction(k)}
                className={`min-h-9 rounded-md px-3 text-xs font-semibold ${row.action === k ? "bg-tint text-plate-ink ring-1 ring-plate/40" : "bg-surface-2 text-soft"}`}>{l}</button>
            ))}
          </div>
        )}
      </Card>
    </li>
  );
}

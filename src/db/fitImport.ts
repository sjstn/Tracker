import { db, getSettings, normalizeRun, saveSettings, type AppDB } from "./db";
import { saveRun } from "./repo";
import type { PlanDay, Run } from "./types";
import { addDays } from "../lib/days";
import { bestEfforts, findExisting, matchPlan, recognize, storedZone, type FitActivity, type PlanMatch, type Recognized } from "../lib/fitAnalysis";
import { settingsZones, type ZoneBounds } from "../lib/hrZones";

export type ImportAction = "new" | "merge" | "skip";

export interface ImportRow {
  activity: FitActivity;
  rec: Recognized;
  match: PlanMatch;
  existing: { run: Run; kind: "imported" | "manual" } | null;
  action: ImportAction;
  runPlanId: number | null;
  planItemId: string | null;
  /** Schnellste Zeiten in der Einheit (nur Laufen) */
  bests: { km: number; seconds: number }[] | null;
  /** Strecken (km), auf denen die Einheit eine neue Bestzeit ist */
  records: number[];
  /** Schon importiert, aber ohne Bestzeiten: die werden beim Speichern ergänzt */
  patch: boolean;
}

/** Offener Termin dieser Art am Tag, der noch nicht von einer anderen Zeile belegt ist. */
export function openItemFor(planDays: PlanDay[], date: string, runPlanId: number | null, taken: Set<string>): string | null {
  if (runPlanId === null) return null;
  const day = planDays.find((d) => d.date === date);
  return day?.items.find((i) => i.status === "planned" && i.ref.kind === "runPlan" && i.ref.id === runPlanId && !taken.has(i.id))?.id ?? null;
}

/** Vorschau: erkennen, Art zuordnen, Doppelte finden. Älteste zuerst; jeder Termin wird höchstens einmal vergeben. */
export async function prepareImport(activities: FitActivity[], database: AppDB = db): Promise<{ rows: ImportRow[]; zones: ZoneBounds | null; planDays: PlanDay[] }> {
  const [settings, plans, planDays, runs] = await Promise.all([getSettings(database), database.runPlans.toArray(), database.planDays.toArray(), database.runs.toArray()]);
  const zones = settingsZones(settings);
  const seen = new Set<string>();
  const taken = new Set<string>();
  const rows: ImportRow[] = [];
  // Bisherige Bestzeiten je Strecke mit Tag, um neue zu erkennen
  const prior = runs.filter((r) => r.sport === "run" && r.bests?.length).flatMap((r) => r.bests!.map((b) => ({ ...b, date: r.date, key: r.fitKey })));
  for (const activity of [...activities].sort((a, b) => a.start.localeCompare(b.start))) {
    if (seen.has(activity.key)) continue;
    seen.add(activity.key);
    const rec = recognize(activity, zones);
    const existing = findExisting(activity, runs);
    const match = matchPlan(activity, rec, plans, planDays, taken);
    // Ergänzen übernimmt Art und Termin des vorhandenen Eintrags
    const merge = existing?.kind === "manual";
    if (!merge && match.planItemId) taken.add(match.planItemId);
    const bests = activity.sport === "run" && activity.track ? bestEfforts(activity.track) : null;
    const records = (bests ?? []).filter((b) => !prior.some((p) => p.key !== activity.key && p.date <= activity.date && Math.abs(p.km - b.km) < 0.001 && p.seconds <= b.seconds)).map((b) => b.km);
    if (bests) prior.push(...bests.map((b) => ({ ...b, date: activity.date, key: activity.key })));
    const imported = existing?.kind === "imported";
    rows.push({
      activity, rec, match, existing,
      action: imported ? "skip" : merge ? "merge" : "new",
      runPlanId: merge ? existing!.run.runPlanId ?? match.runPlanId : match.runPlanId,
      planItemId: merge ? null : match.planItemId,
      bests, records: imported ? [] : records,
      patch: imported && bests !== null && existing!.run.bests == null,
    });
  }
  return { rows, zones, planDays };
}

/** Felder aus der Datei; bei Intervallen sind km und Zeit die Summe der Einheiten (wie beim Eintragen von Hand). */
function runFields(row: ImportRow) {
  const { activity: a, rec } = row;
  const iv = rec.intervals;
  return {
    date: a.date, sport: a.sport, avgHr: a.avgHr !== null ? Math.round(a.avgHr) : null,
    km: iv ? Math.round(iv.reduce((t, i) => t + i.km, 0) * 1000) / 1000 : a.km,
    seconds: iv ? iv.reduce((t, i) => t + i.seconds, 0) : a.seconds,
    swimStyle: a.swimStyle, poolLength: a.poolLength, laps: a.laps,
    intervals: iv, pauseSeconds: iv ? rec.pauseSeconds : null,
    zoneSeconds: rec.zoneSeconds, fitKey: a.key,
    ...(row.bests ? { bests: row.bests } : {}),
  };
}

/** Zonen der Uhr aus der neuesten Aktivität merken; ältere Dateien überschreiben neuere Zonen nicht. */
export async function rememberWatchZones(activities: FitActivity[], database: AppDB = db): Promise<void> {
  const latest = activities.filter((a) => a.watchZones).sort((a, b) => b.start.localeCompare(a.start))[0];
  if (!latest) return;
  const current = (await getSettings(database)).watchZones;
  if (current && current.date > latest.date) return;
  await saveSettings({ watchZones: { bounds: latest.watchZones!.bounds, date: latest.date } }, database);
}

/** Anlegen bzw. ergänzen, älteste zuerst. Gesteigert wird nur durch Einheiten der letzten 7 Tage, damit alte Läufe das Ziel nicht hochtreiben. */
export async function applyImport(rows: ImportRow[], today: string, database: AppDB = db): Promise<{ created: number; merged: number; patched: number }> {
  await rememberWatchZones(rows.map((r) => r.activity), database);
  let created = 0, merged = 0, patched = 0;
  const recent = addDays(today, -7);
  for (const row of rows) {
    // Schon importiert: nur die Bestzeiten nachtragen, sonst nichts anfassen
    if (row.patch && row.existing && row.bests) {
      await database.runs.update(row.existing.run.id!, { bests: row.bests });
      patched++;
    }
    if (row.action === "skip") continue;
    const f = runFields(row);
    if (row.action === "merge" && row.existing) {
      const old = row.existing.run;
      await database.runs.update(old.id!, {
        ...f, note: old.note, runPlanId: row.runPlanId ?? undefined,
        // Von Hand eingetragene Intervalle bleiben, wenn die Datei keine erkennt
        intervals: f.intervals ?? old.intervals ?? null, pauseSeconds: f.intervals ? f.pauseSeconds : old.pauseSeconds ?? null,
        ...(f.intervals ? {} : old.intervals?.length ? { km: old.km, seconds: old.seconds } : {}),
      });
      merged++;
    } else {
      await saveRun(normalizeRun({ ...f, note: null, runPlanId: row.runPlanId ?? undefined, planItemId: row.planItemId ?? undefined }), undefined, database, { progress: f.date >= recent });
      created++;
    }
  }
  return { created, merged, patched };
}

/* ---------- Schon importierte Einheiten neu zuordnen ---------- */

export interface Reassignment { runId: number; date: string; from: number | null; to: number | null }

/**
 * Importierte Einheiten mit der aktuellen Zuordnung prüfen. Einheiten, die einen Termin erledigt haben, bleiben, wie sie sind;
 * ebenso von Hand eingetragene. Liefert nur die, deren Art sich ändern würde.
 */
export async function reassignPreview(database: AppDB = db): Promise<Reassignment[]> {
  const [settings, plans, runs] = await Promise.all([getSettings(database), database.runPlans.toArray(), database.runs.toArray()]);
  const zones = settingsZones(settings);
  const out: Reassignment[] = [];
  for (const r of runs) {
    if (!r.fitKey || r.planItemId) continue;
    const m = matchPlan(r, { zone: storedZone(r, zones), intervals: r.intervals?.length ? r.intervals : null }, plans, []);
    const from = r.runPlanId ?? null;
    if (m.runPlanId !== from) out.push({ runId: r.id!, date: r.date, from, to: m.runPlanId });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Übernimmt die Vorschau. Ändert nur die Art, keine Ziele oder Steigerungen. */
export async function applyReassign(list: Reassignment[], database: AppDB = db): Promise<number> {
  return database.transaction("rw", database.runs, async () => {
    let n = 0;
    for (const x of list) {
      const run = await database.runs.get(x.runId);
      if (!run || (run.runPlanId ?? null) !== x.from) continue;
      await database.runs.update(x.runId, { runPlanId: x.to ?? undefined });
      n++;
    }
    return n;
  });
}

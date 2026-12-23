import { db, getSettings, normalizeRun, type AppDB } from "./db";
import { saveRun } from "./repo";
import type { PlanDay, Run } from "./types";
import { addDays } from "../lib/days";
import { findExisting, matchPlan, recognize, type FitActivity, type PlanMatch, type Recognized } from "../lib/fitAnalysis";
import { effectiveMaxHr } from "../lib/hrZones";
import { currentAge } from "../lib/profile";

export type ImportAction = "new" | "merge" | "skip";

export interface ImportRow {
  activity: FitActivity;
  rec: Recognized;
  match: PlanMatch;
  existing: { run: Run; kind: "imported" | "manual" } | null;
  action: ImportAction;
  runPlanId: number | null;
  planItemId: string | null;
}

/** Offener Termin dieser Art am Tag, der noch nicht von einer anderen Zeile belegt ist. */
export function openItemFor(planDays: PlanDay[], date: string, runPlanId: number | null, taken: Set<string>): string | null {
  if (runPlanId === null) return null;
  const day = planDays.find((d) => d.date === date);
  return day?.items.find((i) => i.status === "planned" && i.ref.kind === "runPlan" && i.ref.id === runPlanId && !taken.has(i.id))?.id ?? null;
}

/** Vorschau: erkennen, Art zuordnen, Doppelte finden. Älteste zuerst; jeder Termin wird höchstens einmal vergeben. */
export async function prepareImport(activities: FitActivity[], database: AppDB = db): Promise<{ rows: ImportRow[]; maxHr: number | null; planDays: PlanDay[] }> {
  const [settings, plans, planDays, runs] = await Promise.all([getSettings(database), database.runPlans.toArray(), database.planDays.toArray(), database.runs.toArray()]);
  const maxHr = effectiveMaxHr(settings.maxHr, currentAge(settings))?.value ?? null;
  const seen = new Set<string>();
  const taken = new Set<string>();
  const rows: ImportRow[] = [];
  for (const activity of [...activities].sort((a, b) => a.start.localeCompare(b.start))) {
    if (seen.has(activity.key)) continue;
    seen.add(activity.key);
    const rec = recognize(activity, maxHr);
    const existing = findExisting(activity, runs);
    const match = matchPlan(activity, rec, plans, planDays, taken);
    // Ergänzen übernimmt Art und Termin des vorhandenen Eintrags
    const merge = existing?.kind === "manual";
    if (!merge && match.planItemId) taken.add(match.planItemId);
    rows.push({
      activity, rec, match, existing,
      action: existing?.kind === "imported" ? "skip" : merge ? "merge" : "new",
      runPlanId: merge ? existing!.run.runPlanId ?? match.runPlanId : match.runPlanId,
      planItemId: merge ? null : match.planItemId,
    });
  }
  return { rows, maxHr, planDays };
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
  };
}

/** Anlegen bzw. ergänzen, älteste zuerst. Gesteigert wird nur durch Einheiten der letzten 7 Tage, damit alte Läufe das Ziel nicht hochtreiben. */
export async function applyImport(rows: ImportRow[], today: string, database: AppDB = db): Promise<{ created: number; merged: number }> {
  let created = 0, merged = 0;
  const recent = addDays(today, -7);
  for (const row of rows) {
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
  return { created, merged };
}

import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { FitActivity } from "../lib/fitAnalysis";
import { AppDB, getSettings, RUN_FIELD_DEFAULTS, RUN_PLAN_FIELD_DEFAULTS, saveSettings } from "./db";
import { applyImport, applyReassign, prepareImport, reassignPreview, rememberWatchZones } from "./fitImport";
import { saveRun } from "./repo";

const WATCH = [104, 124, 144, 165, 185, 208];
const act = (date: string, bounds: number[] | null): FitActivity => ({
  key: date, date, start: `${date}T15:00:00.000Z`, sport: "run", swimStyle: null, poolLength: null, laps: null,
  seconds: 3000, km: 5, avgHr: 138, hr: [], lapList: [], watchZones: bounds ? { bounds, seconds: null } : null,
});

describe("Pulszonen der Uhr", () => {
  it("neueste Aktivität gewinnt, ältere überschreibt nicht; danach gelten sie für neue Einheiten", async () => {
    const db = new AppDB("zones-" + Math.random());
    await db.open();
    await saveSettings({ maxHr: 190 }, db);
    await rememberWatchZones([act("2026-12-17", [100, 120, 140, 160, 180, 200]), act("2026-12-21", WATCH), act("2026-12-22", null)], db);
    expect((await getSettings(db)).watchZones).toEqual({ bounds: WATCH, date: "2026-12-21" });
    await rememberWatchZones([act("2026-12-10", [100, 120, 140, 160, 180, 200])], db);
    expect((await getSettings(db)).watchZones?.date).toBe("2026-12-21");

    const pid = (await db.runPlans.add({ ...RUN_PLAN_FIELD_DEFAULTS, name: "Z2", order: 0, targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null, hrZone: 2 })) as number;
    const id = await saveRun({ ...RUN_FIELD_DEFAULTS, date: "2026-12-23", km: 5, seconds: 2700, note: null, avgHr: 138, runPlanId: pid }, undefined, db);
    expect(await db.runs.get(id)).toMatchObject({ hrZone: 2, hrZoneMin: 124, hrZoneMax: 144 });

    await saveSettings({ zoneSource: "max" }, db);
    const id2 = await saveRun({ ...RUN_FIELD_DEFAULTS, date: "2026-12-23", km: 5, seconds: 2700, note: null, avgHr: 138, runPlanId: pid }, undefined, db);
    expect(await db.runs.get(id2)).toMatchObject({ hrZoneMin: 114, hrZoneMax: 133 });
  });

  it("kaputte gespeicherte Zonen fallen weg", async () => {
    const db = new AppDB("zones-" + Math.random());
    await db.open();
    await saveSettings({ watchZones: { bounds: [1, 2, 3], date: "2026-12-21" }, zoneSource: "x" as never }, db);
    expect(await getSettings(db)).toMatchObject({ watchZones: null, zoneSource: "watch" });
  });
});

describe("Importierte Einheiten neu zuordnen", () => {
  it("schlägt passendere Arten vor; Termine und Einträge von Hand bleiben", async () => {
    const db = new AppDB("reassign-" + Math.random());
    await db.open();
    await saveSettings({ watchZones: { bounds: WATCH, date: "2026-12-01" } }, db);
    const base = { ...RUN_PLAN_FIELD_DEFAULTS, paceMin: null, paceMax: null, targetKind: "duration" as const };
    const run = (await db.runPlans.add({ ...base, name: "Run", order: 0, targetValue: 2700 })) as number;
    const long = (await db.runPlans.add({ ...base, name: "Longrun", order: 1, targetKind: "distance", targetValue: 15 })) as number;
    const r = (o: object) => db.runs.add({ ...RUN_FIELD_DEFAULTS, date: "2026-12-10", note: null, km: 5, seconds: 2700, avgHr: 150, runPlanId: run, fitKey: "k", ...o });
    const longId = await r({ km: 16, seconds: 5700, date: "2026-12-11" });
    const shortId = await r({ km: 1.5, seconds: 600, date: "2026-12-12" });
    await r({ km: 16, seconds: 5700, planItemId: "x" }); // erledigte einen Termin
    await r({ km: 16, seconds: 5700, fitKey: null }); // von Hand
    await r({}); // passt schon

    const list = await reassignPreview(db);
    expect(list).toEqual([
      { runId: longId, date: "2026-12-11", from: run, to: long },
      { runId: shortId, date: "2026-12-12", from: run, to: null },
    ]);
    expect(await applyReassign(list, db)).toBe(2);
    expect((await db.runs.get(longId as number))!.runPlanId).toBe(long);
    expect((await db.runs.get(shortId as number))!.runPlanId).toBeUndefined();
    expect(await reassignPreview(db)).toEqual([]);
  });
});

describe("Bestzeiten beim Import", () => {
  const track = (pace: number, km: number) => [...Array(Math.round(km * pace) + 1)].map((_, t) => ({ t, m: (t / pace) * 1000 }));
  const runAct = (key: string, date: string, pace: number, km = 6): FitActivity => ({
    ...act(date, null), key, start: `${date}T08:00:00.000Z`, km, seconds: Math.round(km * pace), track: track(pace, km),
  });
  it("neue Bestzeit wird erkannt und gespeichert; schon Importiertes bekommt sie nachgetragen", async () => {
    const db = new AppDB("bests-" + Math.random());
    await db.open();
    // Vor der Funktion importiert: ohne Bestzeiten
    const oldId = (await db.runs.add({ ...RUN_FIELD_DEFAULTS, date: "2026-12-01", km: 6, seconds: 1800, note: null, fitKey: "old" })) as number;
    const { rows } = await prepareImport([runAct("old", "2026-12-01", 300), runAct("a", "2026-12-05", 320), runAct("b", "2026-12-10", 290)], db);
    expect(rows.map((r) => [r.activity.key, r.action, r.patch])).toEqual([["old", "skip", true], ["a", "new", false], ["b", "new", false]]);
    // a ist langsamer als old, b schneller
    expect(rows[1].records).toEqual([]);
    expect(rows[2].records).toEqual([1, 5]);
    const res = await applyImport(rows, "2026-12-29", db);
    expect(res).toEqual({ created: 2, merged: 0, patched: 1 });
    expect((await db.runs.get(oldId))!.bests).toEqual([{ km: 1, seconds: 300 }, { km: 5, seconds: 1500 }]);
    const b = (await db.runs.toArray()).find((r) => r.fitKey === "b")!;
    expect(b.bests).toEqual([{ km: 1, seconds: 290 }, { km: 5, seconds: 1450 }]);
    // Ein zweites Mal: nichts mehr nachzutragen
    expect((await prepareImport([runAct("old", "2026-12-01", 300)], db)).rows[0].patch).toBe(false);
  });
});

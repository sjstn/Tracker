import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { FitActivity } from "../lib/fitAnalysis";
import { AppDB, getSettings, RUN_FIELD_DEFAULTS, RUN_PLAN_FIELD_DEFAULTS, saveSettings } from "./db";
import { rememberWatchZones } from "./fitImport";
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

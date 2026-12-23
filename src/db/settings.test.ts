import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { AppDB, DEFAULT_SETTINGS, getSettings, saveSettings } from "./db";

describe("Einstellungen für den Assistenten", () => {
  it("haben Standardwerte, auch bei alten Einträgen", async () => {
    const db = new AppDB("settings-" + Math.random());
    await db.open();
    await db.settings.put({ ...DEFAULT_SETTINGS, birthYear: undefined, setupSeen: undefined, weekCardHidden: "ja" } as never);
    const s = await getSettings(db);
    expect(s.birthYear).toBeNull();
    expect(s.setupSeen).toBe(false);
    expect(s.weekCardHidden).toBe(false);
    expect(s.name).toBeNull();
    expect(s.birthDate).toBeNull();
  });

  it("Coach: Standardwerte bei alten Einträgen, ungültige Werte fallen weg", async () => {
    const db = new AppDB("settings-" + Math.random());
    await db.open();
    const { coachEnabled, coachTargets, coachDismissed, coachRecapSeen, ...old } = DEFAULT_SETTINGS;
    void coachEnabled; void coachTargets; void coachDismissed; void coachRecapSeen;
    await db.settings.put(old as never);
    expect(await getSettings(db)).toMatchObject({ coachEnabled: true, coachTargets: {}, coachDismissed: [], coachRecapSeen: null });
    await db.settings.put({
      ...DEFAULT_SETTINGS, coachEnabled: false, coachRecapSeen: "gestern",
      coachTargets: { enduranceMin: 200, easyShare: 140, strengthMin: "3", foo: 1 },
      coachDismissed: [{ key: "a", week: "2026-12-14", planValue: 3 }, { key: "b", planValue: 6 }, { key: "c" }, null],
    } as never);
    expect(await getSettings(db)).toMatchObject({
      coachEnabled: false, coachRecapSeen: null, coachTargets: { enduranceMin: 200 },
      coachDismissed: [{ key: "a", week: "2026-12-14" }, { key: "b", planValue: 6 }],
    });
  });

  it("verwerfen ungültige Namen und Geburtsdaten", async () => {
    const db = new AppDB("settings-" + Math.random());
    await db.open();
    await db.settings.put({ ...DEFAULT_SETTINGS, name: "  ", birthDate: "04.10.2004" } as never);
    expect(await getSettings(db)).toMatchObject({ name: null, birthDate: null });
    await db.settings.put({ ...DEFAULT_SETTINGS, name: " Justin ", birthDate: "2004-10-04" });
    expect(await getSettings(db)).toMatchObject({ name: "Justin", birthDate: "2004-10-04" });
  });

  it("geben nie das geteilte Standard-Array der Musterwoche zurück", async () => {
    const db = new AppDB("settings-" + Math.random());
    await db.open();
    const s = await getSettings(db);
    s.weekTemplate[0].push({ kind: "routine", id: 1 });
    expect(DEFAULT_SETTINGS.weekTemplate[0]).toEqual([]);
  });

  it("zwei schnelle Änderungen überschreiben sich nicht gegenseitig", async () => {
    const db = new AppDB("settings-" + Math.random());
    await db.open();
    await Promise.all([saveSettings({ heightCm: 182 }, db), saveSettings({ maxHr: 190 }, db)]);
    expect(await getSettings(db)).toMatchObject({ heightCm: 182, maxHr: 190 });
  });
});

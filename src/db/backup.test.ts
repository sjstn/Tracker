import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { isoDate } from "../lib/format";
import { AppDB, getSettings } from "./db";
import { exportBackup, importBackup, markBackupSaved, snoozeBackup } from "./repo";

let db: AppDB;
beforeEach(async () => { db = new AppDB(`backup-${Math.random()}`); await db.open(); });

describe("Sicherung merken", () => {
  it("am Anfang leer", async () => {
    expect(await getSettings(db)).toMatchObject({ lastBackupOn: null, backupSnoozedOn: null });
  });
  it("gespeichert setzt den Tag und hebt das Wegtippen auf", async () => {
    await snoozeBackup("2026-12-20", db);
    expect((await getSettings(db)).backupSnoozedOn).toBe("2026-12-20");
    await markBackupSaved("2026-12-23", db);
    expect(await getSettings(db)).toMatchObject({ lastBackupOn: "2026-12-23", backupSnoozedOn: null });
  });
  it("nach dem Einspielen zählt der Tag der Datei", async () => {
    const json = JSON.parse(await exportBackup(db));
    json.exportedAt = "2026-12-10T12:00:00.000Z";
    await importBackup(JSON.stringify(json), db);
    expect((await getSettings(db)).lastBackupOn).toBe("2026-12-10");
  });
  it("Datei mit Datum in der Zukunft zählt höchstens als heute", async () => {
    const json = JSON.parse(await exportBackup(db));
    json.exportedAt = "2099-01-01T12:00:00.000Z";
    await importBackup(JSON.stringify(json), db);
    expect((await getSettings(db)).lastBackupOn).toBe(isoDate());
  });
  it("Datei ohne lesbares Datum lässt sich trotzdem einspielen", async () => {
    const json = JSON.parse(await exportBackup(db));
    delete json.exportedAt;
    await importBackup(JSON.stringify(json), db);
    expect((await getSettings(db)).lastBackupOn).toBeNull();
  });
});

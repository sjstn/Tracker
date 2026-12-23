import { describe, expect, it } from "vitest";
import { backupAge, backupReminder } from "./backup";

const s = (lastBackupOn: string | null, backupSnoozedOn: string | null = null) => ({ lastBackupOn, backupSnoozedOn });
const today = "2026-12-23";

describe("backupReminder", () => {
  it("ohne Sicherung erst ab 3 Einträgen", () => {
    expect(backupReminder(s(null), 2, today)).toBeNull();
    expect(backupReminder(s(null), 3, today)).toBe("Du hast noch keine Sicherung.");
  });
  it("nach 30 Tagen, vorher nicht", () => {
    expect(backupReminder(s("2026-11-24"), 10, today)).toBeNull();
    expect(backupReminder(s("2026-11-23"), 10, today)).toBe("Deine letzte Sicherung war vor 30 Tagen.");
  });
  it("ohne Einträge nie", () => {
    expect(backupReminder(s("2026-01-01"), 0, today)).toBeNull();
  });
  it("weggetippt: 7 Tage Ruhe", () => {
    expect(backupReminder(s(null, "2026-12-17"), 5, today)).toBeNull();
    expect(backupReminder(s(null, "2026-12-16"), 5, today)).not.toBeNull();
  });
});

describe("backupAge", () => {
  it("als Text", () => {
    expect(backupAge(null, today)).toBe("noch keine");
    expect(backupAge(today, today)).toBe("heute");
    expect(backupAge("2026-12-22", today)).toBe("gestern");
    expect(backupAge("2026-12-20", today)).toBe("vor 3 Tagen");
  });
  it("Datum in der Zukunft (Uhr verstellt) zählt als heute", () => {
    expect(backupAge("2027-01-05", today)).toBe("heute");
  });
});

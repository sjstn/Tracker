import { describe, expect, it } from "vitest";
import { mondayOf, weekLabel, weekRange } from "./weeks";

describe("Wochen", () => {
  it("mondayOf", () => {
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
  });
  it("weekRange ohne Einträge: diese und nächste Woche", () => {
    expect(weekRange(null, "2026-12-23")).toEqual(["2026-12-21", "2026-12-28"]);
  });
  it("weekRange ab erstem Eintrag", () => {
    expect(weekRange("2026-12-03", "2026-12-23")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  });
  it("weekRange: Eintrag in der Zukunft verlängert nicht nach hinten", () => {
    expect(weekRange("2026-12-30", "2026-12-23")).toEqual(["2026-12-21", "2026-12-28"]);
  });
  it("weekLabel", () => {
    const t = "2026-12-23";
    expect(weekLabel("2026-12-21", t)).toBe("Diese Woche");
    expect(weekLabel("2026-12-14", t)).toBe("Letzte Woche");
    expect(weekLabel("2026-12-28", t)).toBe("Nächste Woche");
    expect(weekLabel("2026-12-07", t)).toBe("7.–13. Dez.");
    expect(weekLabel("2026-11-30", t)).toBe("30. Nov. – 6. Dez.");
    expect(weekLabel("2026-12-28", "2027-01-20")).toBe("28. Dez. – 3. Jan.");
  });
});

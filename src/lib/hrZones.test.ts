import { describe, expect, it } from "vitest";
import { effectiveMaxHr, zoneCheck, zoneRange, zoneRanges } from "./hrZones";

describe("Pulszonen", () => {
  it("Max-HF: eigener Wert vor Schätzung", () => {
    expect(effectiveMaxHr(190, 35)).toEqual({ value: 190, estimated: false });
    expect(effectiveMaxHr(null, 35)).toEqual({ value: 185, estimated: true });
    expect(effectiveMaxHr(null, null)).toBeNull();
  });
  it("Zonen in % der Max-HF", () => {
    expect(zoneRange(190, 2)).toEqual({ zone: 2, min: 114, max: 133 });
    expect(zoneRanges(185).map((z) => [z.min, z.max])).toEqual([[93, 111], [111, 130], [130, 148], [148, 167], [167, 185]]);
  });
  it("Zonen-Check mit Grenzen inklusive", () => {
    expect(zoneCheck(128, 114, 133)).toBe("in");
    expect(zoneCheck(133, 114, 133)).toBe("in");
    expect(zoneCheck(134, 114, 133)).toBe("high");
    expect(zoneCheck(110, 114, 133)).toBe("low");
  });
});

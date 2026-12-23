import { describe, expect, it } from "vitest";
import { boundsFromMax, effectiveMaxHr, userZones, validBounds, zoneCheck, zoneRange, zoneRanges } from "./hrZones";

describe("Pulszonen", () => {
  it("Max-HF: eigener Wert vor Schätzung", () => {
    expect(effectiveMaxHr(190, 35)).toEqual({ value: 190, estimated: false });
    expect(effectiveMaxHr(null, 35)).toEqual({ value: 185, estimated: true });
    expect(effectiveMaxHr(null, null)).toBeNull();
  });
  it("Zonen in % der Max-HF", () => {
    expect(zoneRange(boundsFromMax(190), 2)).toEqual({ zone: 2, min: 114, max: 133 });
    expect(zoneRanges(boundsFromMax(185)).map((z) => [z.min, z.max])).toEqual([[93, 111], [111, 130], [130, 148], [148, 167], [167, 185]]);
  });
  it("Zonen der Uhr gehen vor, außer Max-HF ist gewählt", () => {
    const watch = { bounds: [104, 124, 144, 165, 185, 208], date: "2026-12-21" };
    expect(userZones({ maxHr: 190, watchZones: watch, zoneSource: "watch" }, 35)).toEqual({ bounds: watch.bounds, source: "watch", since: "2026-12-21" });
    expect(userZones({ maxHr: 190, watchZones: watch, zoneSource: "max" }, 35)?.source).toBe("max");
    expect(userZones({ maxHr: null, watchZones: null, zoneSource: "watch" }, 35)).toEqual({ bounds: boundsFromMax(185), source: "age", since: null });
    expect(userZones({ maxHr: null, watchZones: null, zoneSource: "watch" }, null)).toBeNull();
    expect(zoneRange(watch.bounds, 2)).toEqual({ zone: 2, min: 124, max: 144 });
  });
  it("Grenzen prüfen: sechs aufsteigende Pulswerte", () => {
    expect(validBounds([104, 124, 144, 165, 185, 208])).toEqual([104, 124, 144, 165, 185, 208]);
    expect(validBounds([104, 124, 144, 165, 185])).toBeNull();
    expect(validBounds([104, 124, 124, 165, 185, 208])).toBeNull();
    expect(validBounds("x")).toBeNull();
  });
  it("Zonen-Check mit Grenzen inklusive", () => {
    expect(zoneCheck(128, 114, 133)).toBe("in");
    expect(zoneCheck(133, 114, 133)).toBe("in");
    expect(zoneCheck(134, 114, 133)).toBe("high");
    expect(zoneCheck(110, 114, 133)).toBe("low");
  });
});

import { describe, expect, it } from "vitest";
import { fmtDistance, fmtTotalTime, kmFromLaps, roundDistanceKm, sportLabel, SPORTS, swimStyleLabel, tempo } from "./sports";

describe("Sportarten", () => {
  it("Reihenfolge und Namen", () => {
    expect(SPORTS.map((s) => s.label)).toEqual(["Laufen", "Rad indoor", "Rad outdoor", "Schwimmen"]);
    expect(sportLabel("bike_outdoor")).toBe("Rad outdoor");
    expect(swimStyleLabel("breaststroke")).toBe("Brust");
  });
  it("Tempo je Sportart", () => {
    expect(tempo("run", 5, 1800)).toEqual({ value: "6:00", unit: "/km" });
    expect(tempo("bike_indoor", 18.2, 2700)).toEqual({ value: "24,3", unit: "km/h" });
    expect(tempo("swim", 1.5, 1875)).toEqual({ value: "2:05", unit: "/100 m" });
    expect(tempo("run", 0, 1800)).toBeNull();
  });
  it("Distanz anzeigen, Bahnen umrechnen, runden", () => {
    expect(fmtDistance("swim", 1)).toBe("1.000 m");
    expect(fmtDistance("swim", 0.75)).toBe("750 m");
    expect(fmtDistance("bike_outdoor", 18.24)).toBe("18,2 km");
    expect(kmFromLaps(40, 25)).toBe(1);
    expect(kmFromLaps(30, 50)).toBe(1.5);
    expect(roundDistanceKm("swim", 1.0123)).toBe(1);
    expect(roundDistanceKm("swim", 1.0130)).toBe(1.025);
    expect(roundDistanceKm("run", 5.356)).toBe(5.4);
  });
  it("Wochenzeit kurz", () => {
    expect(fmtTotalTime(0)).toBe("0 min");
    expect(fmtTotalTime(2700)).toBe("45 min");
    expect(fmtTotalTime(8100)).toBe("2:15 h");
    expect(fmtTotalTime(3629)).toBe("1:00 h");
  });
});

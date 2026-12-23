import { describe, expect, it } from "vitest";
import { addRow, completeIntervals, describeIntervals, incompleteRows, pauseFromRow, plannedFromRows, rowsFromIntervals, rowTempo, sumIntervals, type IntervalRow } from "./intervals";

const r = (dist = "", min = "", sec = ""): IntervalRow => ({ dist, min, sec });

describe("Einheiten eintragen", () => {
  it("Plus übernimmt nur die Distanz, bei Zeit-Plänen nur die Zeit", () => {
    expect(addRow([r("800", "3", "20")], "distance")).toEqual([r("800", "3", "20"), r("800")]);
    expect(addRow([r("800", "3", "20")], "duration")).toEqual([r("800", "3", "20"), r("", "3", "20")]);
    expect(addRow([], "distance")).toEqual([r()]);
  });
  it("Meter beim Laufen und Schwimmen, Kilometer beim Rad", () => {
    expect(completeIntervals("run", [r("800", "3", "20")])).toEqual([{ km: 0.8, seconds: 200 }]);
    expect(completeIntervals("swim", [r("100", "", "95")])).toEqual([{ km: 0.1, seconds: 95 }]);
    expect(completeIntervals("bike_indoor", [r("5,5", "8")])).toEqual([{ km: 5.5, seconds: 480 }]);
  });
  it("Tausenderpunkt bei Metern", () => {
    expect(completeIntervals("run", [r("1.000", "4")])).toEqual([{ km: 1, seconds: 240 }]);
    expect(completeIntervals("bike_indoor", [r("1.250", "4")])).toEqual([{ km: 1.25, seconds: 240 }]);
  });
  it("halb ausgefüllte zählen als unvollständig, leere nicht", () => {
    const rows = [r("800", "3", "20"), r("800"), r("", "3"), r()];
    expect(completeIntervals("run", rows)).toHaveLength(1);
    expect(incompleteRows("run", rows)).toBe(2);
  });
  it("Summe ohne Rundungsreste", () => {
    expect(sumIntervals([{ km: 0.1, seconds: 20 }, { km: 0.2, seconds: 45 }])).toEqual({ km: 0.3, seconds: 65 });
  });
  it("Tempo je Einheit", () => {
    expect(rowTempo("run", r("800", "3", "20"))).toBe("4:10 /km");
    expect(rowTempo("run", r("800"))).toBeNull();
  });
  it("Einheiten zurück in Textfelder", () => {
    expect(rowsFromIntervals("run", [{ km: 0.8, seconds: 200 }, { km: 1.2, seconds: null }])).toEqual([r("800", "3", "20"), r("1200")]);
    expect(rowsFromIntervals("bike_outdoor", [{ km: 5.5, seconds: 45 }])).toEqual([r("5,5", "", "45")]);
  });
});

describe("Einheiten planen", () => {
  it("nach Distanz oder Zeit, das andere bleibt leer", () => {
    expect(plannedFromRows("run", [r("800", "3", "20")], "distance")).toEqual([{ km: 0.8, seconds: null }]);
    expect(plannedFromRows("run", [r("800", "3", "20")], "duration")).toEqual([{ km: null, seconds: 200 }]);
  });
  it("fehlender Wert macht den Plan ungültig", () => {
    expect(plannedFromRows("run", [r("800"), r()], "distance")).toBeNull();
    expect(plannedFromRows("run", [], "distance")).toBeNull();
  });
  it("Pause: leer oder null = keine", () => {
    expect(pauseFromRow({ min: "2", sec: "" })).toBe(120);
    expect(pauseFromRow({ min: "", sec: "0" })).toBeNull();
  });
});

describe("describeIntervals", () => {
  const km = (v: number) => ({ km: v, seconds: null });
  it("gleiche zusammengefasst, mit Pause", () => {
    expect(describeIntervals("run", [km(0.8), km(0.8), km(0.8)], 120)).toBe("3 × 800 m, 2:00 Pause");
  });
  it("Pyramide und Rad", () => {
    expect(describeIntervals("run", [km(0.4), km(0.8), km(0.4)], null)).toBe("400 m + 800 m + 400 m");
    expect(describeIntervals("bike_indoor", [km(5), km(5)], null)).toBe("2 × 5 km");
  });
  it("Rad-Distanzen ungerundet", () => {
    expect(describeIntervals("bike_indoor", [km(1.25), km(1.3)], null)).toBe("1,25 km + 1,3 km");
  });
  it("nach Zeit", () => {
    expect(describeIntervals("run", [{ km: null, seconds: 180 }, { km: null, seconds: 180 }, { km: null, seconds: 45 }], 60)).toBe("2 × 3:00 min + 0:45 min, 1:00 Pause");
  });
  it("gelaufene Einheiten nach Distanz, auch wenn die Zeiten verschieden sind", () => {
    expect(describeIntervals("run", [{ km: 0.8, seconds: 200 }, { km: 0.8, seconds: 205 }], null)).toBe("2 × 800 m");
  });
});

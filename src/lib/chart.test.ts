import { describe, expect, it } from "vitest";
import { linePath, nearestPoint, valueScale } from "./chart";

describe("valueScale", () => {
  it("größter Wert oben (0), kleinster unten (1)", () => {
    const s = valueScale([10, 20, 15]);
    expect([s.top, s.bottom]).toEqual([20, 10]);
    expect([s.at(20), s.at(10), s.at(15)]).toEqual([0, 1, 0.5]);
  });
  it("umgedreht: kleinster Wert oben (Pace)", () => {
    const s = valueScale([300, 400], { invert: true });
    expect([s.top, s.bottom]).toEqual([300, 400]);
    expect(s.at(300)).toBe(0);
  });
  it("Band gehört zum sichtbaren Bereich", () => {
    const s = valueScale([120, 125], { include: [114, 133] });
    expect([s.top, s.bottom]).toEqual([133, 114]);
  });
  it("lauter gleiche Werte liegen in der Mitte", () => {
    expect(valueScale([5, 5]).at(5)).toBe(0.5);
  });
});

describe("nearestPoint", () => {
  it("nächster Punkt zur Fingerposition", () => {
    const pts = [{ x: 0, y: 0 }, { x: 50, y: 90 }, { x: 100, y: 0 }];
    expect(nearestPoint(pts, 70, 0)).toBe(1);
    expect(nearestPoint(pts, 999, 0)).toBe(2);
  });
  it("gleicher Tag: die Höhe entscheidet", () => {
    const pts = [{ x: 50, y: 10 }, { x: 50, y: 80 }];
    expect(nearestPoint(pts, 55, 70)).toBe(1);
    expect(nearestPoint(pts, 55, 20)).toBe(0);
  });
});

describe("linePath", () => {
  it("verbindet Punkte und überspringt Einträge ohne Wert", () => {
    expect(linePath([0, 10, 20], [5, null, 7])).toBe("M0.0,5.0 L20.0,7.0");
  });
  it("beginnt beim ersten vorhandenen Wert", () => {
    expect(linePath([0, 10, 20], [null, 6, 7])).toBe("M10.0,6.0 L20.0,7.0");
    expect(linePath([0], [null])).toBe("");
  });
});

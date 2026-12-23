import { describe, expect, it } from "vitest";
import { nearestIndex, valueScale } from "./chart";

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

describe("nearestIndex", () => {
  it("nächster Punkt zur Fingerposition", () => {
    expect(nearestIndex([0, 50, 100], 70)).toBe(1);
    expect(nearestIndex([0, 50, 100], 999)).toBe(2);
  });
});

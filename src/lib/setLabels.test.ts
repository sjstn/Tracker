import { describe, expect, it } from "vitest";
import { setLabels } from "./setLabels";

const s = (isWarmup: boolean) => ({ isWarmup });

describe("Satz-Beschriftung", () => {
  it("Arbeitssätze zählen ab 1, auch nach Aufwärmsätzen", () => {
    expect(setLabels([s(true), s(false), s(false), s(false)])).toEqual(["A", "1", "2", "3"]);
    expect(setLabels([s(true), s(true), s(false)])).toEqual(["A", "A", "1"]);
  });
  it("ohne Aufwärmsatz und leer", () => {
    expect(setLabels([s(false), s(false)])).toEqual(["1", "2"]);
    expect(setLabels([])).toEqual([]);
  });
});

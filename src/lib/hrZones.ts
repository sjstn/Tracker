import type { HrZone } from "../db/types";

/** Ohne Max-HF und Alter gibt es keine Zahlen, nur diesen Hinweis. */
export const NO_ZONES_HINT = "Trag unter „Ich“ dein Alter oder deine Max-HF ein, dann siehst du deine Zonen.";

export interface ZoneRange { zone: HrZone; min: number; max: number }

/** Eigene Max-HF, sonst 220 − Alter; ohne beides keine Zonen. */
export function effectiveMaxHr(maxHr: number | null, age: number | null): { value: number; estimated: boolean } | null {
  if (maxHr) return { value: maxHr, estimated: false };
  if (age !== null && age > 0) return { value: 220 - age, estimated: true };
  return null;
}

/** Zonen wie Garmin-Standard in % der Max-HF: Z1 50–60 %, Z2 60–70 % … Z5 90–100 %. */
export function zoneRange(max: number, zone: HrZone): ZoneRange {
  return { zone, min: Math.round(max * (0.4 + 0.1 * zone)), max: Math.round(max * (0.5 + 0.1 * zone)) };
}

export const zoneRanges = (max: number): ZoneRange[] => ([1, 2, 3, 4, 5] as const).map((z) => zoneRange(max, z));

export function zoneCheck(avgHr: number, min: number, max: number): "in" | "high" | "low" {
  return avgHr > max ? "high" : avgHr < min ? "low" : "in";
}

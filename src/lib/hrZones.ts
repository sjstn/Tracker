import type { HrZone, Settings } from "../db/types";
import { currentAge } from "./profile";

/** Ohne Max-HF und Alter gibt es keine Zahlen, nur diesen Hinweis. */
export const NO_ZONES_HINT = "Trag unter „Ich“ dein Alter oder deine Max-HF ein oder importier eine Garmin-Aktivität, dann siehst du deine Zonen.";

export interface ZoneRange { zone: HrZone; min: number; max: number }

/** Eigene Max-HF, sonst 220 − Alter; ohne beides keine Zonen. */
export function effectiveMaxHr(maxHr: number | null, age: number | null): { value: number; estimated: boolean } | null {
  if (maxHr) return { value: maxHr, estimated: false };
  if (age !== null && age > 0) return { value: 220 - age, estimated: true };
  return null;
}

/** Sechs Pulswerte: Untergrenze Zone 1, die Grenzen dazwischen, Obergrenze Zone 5. */
export type ZoneBounds = number[];

/** Zonen wie Garmin-Standard in % der Max-HF: Z1 50–60 %, Z2 60–70 % … Z5 90–100 %. */
export const boundsFromMax = (max: number): ZoneBounds => [0, 1, 2, 3, 4, 5].map((i) => Math.round(max * (0.5 + 0.1 * i)));

/** Sechs aufsteigende, plausible Pulswerte, sonst null. */
export function validBounds(v: unknown): ZoneBounds | null {
  if (!Array.isArray(v) || v.length !== 6) return null;
  const ok = v.every((x, i) => typeof x === "number" && Number.isFinite(x) && x >= 40 && x <= 240 && (i === 0 || x > v[i - 1]));
  return ok ? v.map(Math.round) : null;
}

export function zoneRange(bounds: ZoneBounds, zone: HrZone): ZoneRange {
  return { zone, min: bounds[zone - 1], max: bounds[zone] };
}

export const zoneRanges = (bounds: ZoneBounds): ZoneRange[] => ([1, 2, 3, 4, 5] as const).map((z) => zoneRange(bounds, z));

export interface UserZones { bounds: ZoneBounds; source: "watch" | "max" | "age"; /** Tag der Aktivität, aus der die Uhr-Zonen stammen */ since: string | null }

/** Zonen der Uhr (aus dem letzten Garmin-Import) gehen vor, sonst Max-HF, sonst Schätzung aus dem Alter. */
export function userZones(s: Pick<Settings, "maxHr" | "watchZones" | "zoneSource">, age: number | null): UserZones | null {
  if (s.watchZones && s.zoneSource !== "max") return { bounds: s.watchZones.bounds, source: "watch", since: s.watchZones.date };
  const max = effectiveMaxHr(s.maxHr, age);
  return max ? { bounds: boundsFromMax(max.value), source: max.estimated ? "age" : "max", since: null } : null;
}

export const settingsZones = (s: Settings): ZoneBounds | null => userZones(s, currentAge(s))?.bounds ?? null;

export function zoneCheck(avgHr: number, min: number, max: number): "in" | "high" | "low" {
  return avgHr > max ? "high" : avgHr < min ? "low" : "in";
}

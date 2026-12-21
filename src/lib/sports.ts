import type { Sport, SwimStyle } from "../db/types";
import { fmt, fmtPace } from "./format";

export const SPORTS: { id: Sport; label: string }[] = [
  { id: "run", label: "Laufen" },
  { id: "bike_indoor", label: "Rad indoor" },
  { id: "bike_outdoor", label: "Rad outdoor" },
  { id: "swim", label: "Schwimmen" },
];

export const SWIM_STYLES: { id: SwimStyle; label: string }[] = [
  { id: "freestyle", label: "Kraul" },
  { id: "breaststroke", label: "Brust" },
  { id: "backstroke", label: "Rücken" },
  { id: "butterfly", label: "Delfin" },
  { id: "mixed", label: "gemischt" },
];

export const sportLabel = (s: Sport) => SPORTS.find((x) => x.id === s)?.label ?? "Ausdauer";
export const swimStyleLabel = (s: SwimStyle) => SWIM_STYLES.find((x) => x.id === s)?.label ?? "";
export const isBike = (s: Sport) => s === "bike_indoor" || s === "bike_outdoor";

/** Tempo in der üblichen Form: Laufen min/km, Rad km/h, Schwimmen min/100 m. */
export function tempo(sport: Sport, km: number, seconds: number): { value: string; unit: string } | null {
  if (!(km > 0) || !(seconds > 0)) return null;
  if (isBike(sport)) return { value: fmt(km / (seconds / 3600), 1), unit: "km/h" };
  if (sport === "swim") return { value: fmtPace(seconds / (km * 10)), unit: "/100 m" };
  return { value: fmtPace(seconds / km), unit: "/km" };
}

/** Schwimmen in Metern, sonst km mit einer Nachkommastelle. */
export function fmtDistance(sport: Sport, km: number): string {
  return sport === "swim" ? `${Math.round(km * 1000).toLocaleString("de-DE")} m` : `${fmt(km, 1)} km`;
}

export const kmFromLaps = (laps: number, poolLength: 25 | 50) => (laps * poolLength) / 1000;

/** Toleranz beim Distanzziel. */
export const DISTANCE_TOLERANCE_KM: Record<Sport, number> = { run: 0.1, bike_indoor: 0.2, bike_outdoor: 0.2, swim: 0.025 };

/** Schwimmen auf 25 m, sonst auf 0,1 km. */
export function roundDistanceKm(sport: Sport, km: number): number {
  const step = sport === "swim" ? 0.025 : 0.1;
  return Math.round(Math.round(km / step) * step * 1000) / 1000;
}

/** Summe der Ausdauer-Zeit: unter einer Stunde "45 min", sonst "2:15 h". */
export function fmtTotalTime(seconds: number): string {
  const min = Math.round(seconds / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")} h`;
}

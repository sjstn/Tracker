import type { HrZone, RunPlan, Sport, SwimStyle } from "../db/types";
import { zoneRange, type ZoneBounds } from "./hrZones";
import { fmtInput, fmtMinutes, fmtPace, num, parsePace } from "./format";
import { describeIntervals, pauseFromRow, pauseToRow, plannedBy, plannedFromRows, rowsFromIntervals, type IntervalBy, type IntervalRow } from "./intervals";
import { DISTANCE_TOLERANCE_KM, fmtDistance } from "./sports";

export type RunTarget = Pick<RunPlan, "sport" | "targetKind" | "targetValue" | "paceMin" | "paceMax">;
export interface RunCheck { reached: boolean; pace: "in" | "fast" | "slow" | null; paceSec: number }

// Kleine Toleranz, damit 44:50 bei 45 min nicht als verfehlt gilt
const TOLERANCE_SECONDS = 60;

export function checkRun(plan: RunTarget, km: number, seconds: number): RunCheck {
  const reached = plan.targetKind === "none" || plan.targetKind === "intervals" ? true
    : plan.targetKind === "duration" ? seconds >= plan.targetValue - TOLERANCE_SECONDS
    : km >= plan.targetValue - DISTANCE_TOLERANCE_KM[plan.sport] - 1e-9;
  const paceSec = Math.round(seconds / km);
  let pace: RunCheck["pace"] = null;
  if (plan.sport === "run" && (plan.paceMin !== null || plan.paceMax !== null)) {
    pace = plan.paceMin !== null && paceSec < plan.paceMin ? "fast" : plan.paceMax !== null && paceSec > plan.paceMax ? "slow" : "in";
  }
  return { reached, pace, paceSec };
}

/** Ziel in Worten: "45 min · Zone 2: 114–133", "1.500 m", "Einfach machen". Ohne bekannte Zonen nur "Zone 2". */
export function describeTarget(plan: RunTarget & Partial<Pick<RunPlan, "hrZone" | "intervals" | "pauseSeconds">>, zones?: ZoneBounds | null): string {
  const parts: string[] = [];
  if (plan.targetKind === "duration") parts.push(fmtMinutes(plan.targetValue));
  if (plan.targetKind === "distance") parts.push(fmtDistance(plan.sport, plan.targetValue));
  if (plan.targetKind === "intervals" && plan.intervals) parts.push(describeIntervals(plan.sport, plan.intervals, plan.pauseSeconds ?? null));
  const { paceMin: a, paceMax: b } = plan;
  if (plan.sport === "run") {
    if (a !== null && b !== null) parts.push(`${fmtPace(a)}–${fmtPace(b)} /km`);
    else if (a !== null) parts.push(`nicht schneller als ${fmtPace(a)} /km`);
    else if (b !== null) parts.push(`nicht langsamer als ${fmtPace(b)} /km`);
  }
  if (plan.hrZone) {
    const r = zones ? zoneRange(zones, plan.hrZone) : null;
    parts.push(r ? `Zone ${plan.hrZone}: ${r.min}–${r.max}` : `Zone ${plan.hrZone}`);
  }
  return parts.join(" · ") || "Einfach machen";
}

/** Formularwerte als Text. Dauer in Minuten, Distanz in km bzw. beim Schwimmen in Metern; Steigerung und Obergrenze in derselben Einheit, Prozent als Zahl. */
export interface RunPlanForm {
  name: string;
  sport: Sport;
  swimStyle: SwimStyle | "";
  targetKind: RunPlan["targetKind"];
  target: string;
  paceFrom: string;
  paceTo: string;
  hrZone: "" | `${HrZone}`;
  incrementType: "" | "fixed" | "percent";
  increment: string;
  cap: string;
  /** Nur bei targetKind "intervals" */
  intervalBy: IntervalBy;
  intervals: IntervalRow[];
  pause: { min: string; sec: string };
}
/** Leeres Formular für eine neue Art: Laufen, 45 min, ohne Pace, Zone und Steigerung. */
export const blankRunPlanForm = (name: string, sport: Sport = "run"): RunPlanForm => ({
  name, sport, swimStyle: "", targetKind: "duration", target: "45", paceFrom: "", paceTo: "", hrZone: "", incrementType: "", increment: "", cap: "",
  intervalBy: "distance", intervals: [], pause: { min: "", sec: "" },
});
export type RunPlanErrors = Partial<Record<keyof RunPlanForm, string>>;

const optPace = (v: string) => (v.trim() ? parsePace(v) : null);
/** Dauer oder Distanz: eine einzelne Zahl als Ziel */
export const hasNumericTarget = (kind: RunPlan["targetKind"]) => kind === "duration" || kind === "distance";
const hasIncrement = (f: RunPlanForm) => hasNumericTarget(f.targetKind) && f.incrementType !== "";

/** Formularzahl (min, km oder m) → gespeicherte Einheit (s bzw. km). */
function toStored(f: Pick<RunPlanForm, "sport" | "targetKind">, v: number): number {
  if (f.targetKind === "duration") return Math.round(v * 60);
  return f.sport === "swim" ? v / 1000 : v;
}
function fromStored(p: Pick<RunPlan, "sport" | "targetKind">, v: number): number {
  if (p.targetKind === "duration") return v / 60;
  return p.sport === "swim" ? Math.round(v * 1000) : v;
}

export function validateRunPlan(f: RunPlanForm): RunPlanErrors {
  const e: RunPlanErrors = {};
  if (!f.name.trim()) e.name = "Gib der Art einen Namen, z. B. Rad Zone 2.";
  if (f.targetKind === "intervals" && !plannedFromRows(f.sport, f.intervals, f.intervalBy)) {
    e.intervals = f.intervalBy === "distance" ? "Trag für jede Einheit eine Distanz ein." : "Trag für jede Einheit eine Zeit ein.";
  }
  if (hasNumericTarget(f.targetKind) && !(num(f.target) > 0)) {
    e.target = f.targetKind === "duration" ? "Trag die Dauer in Minuten ein, z. B. 45."
      : f.sport === "swim" ? "Trag die Distanz in Metern ein, z. B. 1500." : "Trag die Distanz in km ein, z. B. 10.";
  }
  if (f.sport === "run") {
    const a = optPace(f.paceFrom), b = optPace(f.paceTo);
    if (Number.isNaN(a)) e.paceFrom = "Pace als Minuten:Sekunden, z. B. 6:15.";
    if (Number.isNaN(b)) e.paceTo = "Pace als Minuten:Sekunden, z. B. 6:45.";
    if (a !== null && b !== null && !Number.isNaN(a) && !Number.isNaN(b) && a > b) e.paceTo = '"bis" darf nicht schneller sein als "von".';
  }
  if (hasIncrement(f)) {
    if (!(num(f.increment) > 0)) e.increment = f.incrementType === "percent" ? "Trag die Steigerung in Prozent ein, z. B. 10." : "Trag die Steigerung ein, z. B. 5.";
    if (!(num(f.cap) >= num(f.target))) e.cap = "Die Obergrenze darf nicht unter dem Ziel liegen.";
  }
  return e;
}

export function runPlanFromForm(f: RunPlanForm): Omit<RunPlan, "id" | "order" | "lastIncreaseOn" | "previousTarget"> {
  const inc = hasIncrement(f);
  const run = f.sport === "run";
  return {
    name: f.name.trim(),
    sport: f.sport,
    swimStyle: f.sport === "swim" && f.swimStyle ? f.swimStyle : null,
    targetKind: f.targetKind,
    targetValue: hasNumericTarget(f.targetKind) ? toStored(f, num(f.target)) : 0,
    paceMin: run ? optPace(f.paceFrom) : null,
    paceMax: run ? optPace(f.paceTo) : null,
    hrZone: f.hrZone ? (Number(f.hrZone) as HrZone) : null,
    incrementType: inc ? (f.incrementType as "fixed" | "percent") : null,
    incrementValue: inc ? (f.incrementType === "percent" ? num(f.increment) : toStored(f, num(f.increment))) : null,
    targetCap: inc ? toStored(f, num(f.cap)) : null,
    intervals: f.targetKind === "intervals" ? plannedFromRows(f.sport, f.intervals, f.intervalBy) : null,
    pauseSeconds: f.targetKind === "intervals" ? pauseFromRow(f.pause) : null,
  };
}

export function formFromRunPlan(p: RunPlan): RunPlanForm {
  return {
    name: p.name,
    sport: p.sport,
    swimStyle: p.swimStyle ?? "",
    targetKind: p.targetKind,
    target: hasNumericTarget(p.targetKind) ? fmtInput(fromStored(p, p.targetValue)) : "",
    paceFrom: p.paceMin !== null ? fmtPace(p.paceMin) : "",
    paceTo: p.paceMax !== null ? fmtPace(p.paceMax) : "",
    hrZone: p.hrZone ? (String(p.hrZone) as RunPlanForm["hrZone"]) : "",
    incrementType: p.incrementType ?? "",
    increment: p.incrementValue === null ? "" : fmtInput(p.incrementType === "percent" ? p.incrementValue : fromStored(p, p.incrementValue)),
    cap: p.targetCap === null ? "" : fmtInput(fromStored(p, p.targetCap)),
    intervalBy: plannedBy(p.intervals ?? null),
    intervals: rowsFromIntervals(p.sport, p.intervals ?? []),
    pause: pauseToRow(p.pauseSeconds ?? null),
  };
}

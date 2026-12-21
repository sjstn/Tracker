import type { Focus } from "../db/types";
import { PRESETS, type DraftRef, type Preset } from "./presets";

export const FOCUS_OPTIONS: { id: Focus; title: string; text: string }[] = [
  { id: "gym", title: "Nur Gym", text: "Krafttraining mit Plänen und Gewichtssteigerung." },
  { id: "cardio", title: "Nur Cardio", text: "Laufen, Rad und Schwimmen mit Pulszonen." },
  { id: "hybrid", title: "Hybrid", text: "Kraft und Ausdauer im Wechsel." },
];

export type SetupStep = "welcome" | "focus" | "about" | "rules" | "preset" | "week" | "runs" | "done";

/** Reihenfolge des Assistenten: Gym ohne Ausdauer-Ziele, Cardio ohne Kraft-Regeln. */
export function setupSteps(focus: Focus): SetupStep[] {
  return (["welcome", "focus", "about", "rules", "preset", "week", "runs", "done"] as SetupStep[])
    .filter((s) => !(focus === "gym" && s === "runs") && !(focus === "cardio" && s === "rules"));
}

const PRESET_IDS: Record<Focus, string[]> = {
  gym: ["ppl", "fullbody3", "empty"],
  cardio: ["running", "runbike", "empty"],
  hybrid: ["hybrid", "fullbody", "empty"],
};
export const presetsFor = (focus: Focus): Preset[] => PRESET_IDS[focus].map((id) => PRESETS.find((p) => p.id === id)!);

export const refKindsFor = (focus: Focus): DraftRef["kind"][] =>
  focus === "gym" ? ["routine"] : focus === "cardio" ? ["runPlan"] : ["routine", "runPlan"];

export type TourCardId = "plan" | "exercises" | "order" | "week" | "endurance" | "log" | "zones";
export function tourCardIds(focus: Focus): TourCardId[] {
  if (focus === "gym") return ["plan", "exercises", "order", "week"];
  if (focus === "cardio") return ["endurance", "log", "zones", "week"];
  return ["plan", "exercises", "endurance", "order", "week"];
}

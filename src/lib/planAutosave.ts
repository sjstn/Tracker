import type { RunPlan } from "../db/types";
import { progressionReset } from "./endurance";
import { blankRow } from "./intervals";
import { hasNumericTarget, runPlanFromForm, validateRunPlan, type RunPlanForm } from "./runTarget";

type Kind = RunPlan["targetKind"];
export type KeptTargets = Partial<Record<Kind, Pick<RunPlanForm, "target" | "increment" | "cap" | "incrementType">>>;

/** Was gespeichert werden soll; null, solange Angaben fehlen – dann gilt der letzte vollständige Stand weiter. */
export function planPatch(saved: RunPlan, f: RunPlanForm): Partial<RunPlan> | null {
  if (Object.keys(validateRunPlan(f)).length) return null;
  const next = runPlanFromForm(f);
  return { ...next, ...progressionReset(saved, next) };
}

/** Zielart wechseln. Die Werte der bisherigen Art merken, damit ein versehentlicher Tipp nichts kostet. */
export function switchTarget(f: RunPlanForm, kind: Kind, kept: KeptTargets): { form: RunPlanForm; kept: KeptTargets } {
  const { target, increment, cap, incrementType } = f;
  const back = kept[kind] ?? { target: "", increment: "", cap: "", incrementType: hasNumericTarget(kind) ? incrementType : "" };
  return {
    form: { ...f, targetKind: kind, ...back, intervals: kind === "intervals" && !f.intervals.length ? [blankRow()] : f.intervals },
    kept: { ...kept, [f.targetKind]: { target, increment, cap, incrementType } },
  };
}

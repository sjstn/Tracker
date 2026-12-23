import type { HrZone, RunPlan } from "../db/types";
import { progressionReset } from "./endurance";
import { blankRow } from "./intervals";
import { hasNumericTarget, runPlanFromForm, validateRunPlan, type RunPlanForm } from "./runTarget";

type Kind = RunPlan["targetKind"];
export type KeptTargets = Partial<Record<Kind, Pick<RunPlanForm, "target" | "increment" | "cap" | "incrementType">>>;

/**
 * Was gespeichert werden soll. Fehlt etwas am Ziel, gilt das letzte vollständige weiter; Name und Zone hängen nicht daran.
 * `opened`: Stand beim Öffnen. Wer umschaltet und wieder zurück, behält damit die gemerkte Steigerung.
 */
export function planPatch(saved: RunPlan, f: RunPlanForm, opened: RunPlan = saved): Partial<RunPlan> {
  const errors = validateRunPlan(f);
  if (Object.keys(errors).length) return { ...(errors.name ? {} : { name: f.name.trim() }), hrZone: f.hrZone ? (Number(f.hrZone) as HrZone) : null };
  const next = runPlanFromForm(f);
  const reset = progressionReset(saved, next);
  const isBack = "lastIncreaseOn" in reset && !("lastIncreaseOn" in progressionReset(opened, next));
  return { ...next, ...(isBack ? { lastIncreaseOn: opened.lastIncreaseOn, previousTarget: opened.previousTarget ?? null } : reset) };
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

import { describe, expect, it } from "vitest";
import { RUN_PLAN_FIELD_DEFAULTS } from "../db/db";
import type { RunPlan } from "../db/types";
import { planPatch, switchTarget } from "./planAutosave";
import { formFromRunPlan, runPlanFromForm } from "./runTarget";

const plan: RunPlan = {
  ...RUN_PLAN_FIELD_DEFAULTS, id: 1, order: 0, name: "Zone 2", sport: "run", targetKind: "duration", targetValue: 45 * 60,
  paceMin: 390, paceMax: 420, hrZone: 2, incrementType: "fixed", incrementValue: 300, targetCap: 3600, lastIncreaseOn: "2026-12-21", previousTarget: 2400,
};
const form = formFromRunPlan(plan);

describe("Ausdauer-Art von selbst speichern", () => {
  it("vollständige Angaben ergeben die Änderung, die Steigerung bleibt gemerkt", () => {
    const p = planPatch(plan, { ...form, target: "50" })!;
    expect(p.targetValue).toBe(3000);
    expect(p).not.toHaveProperty("lastIncreaseOn");
  });
  it("fehlt etwas am Ziel, bleibt das alte Ziel; Name und Zone sind trotzdem gespeichert", () => {
    expect(planPatch(plan, { ...form, target: "", name: "Locker", hrZone: "3" })).toEqual({ name: "Locker", hrZone: 3 });
    expect(planPatch(plan, { ...form, name: " " })).toEqual({ hrZone: 2 });
  });
  it("versehentlich umgeschaltet und zurück: Die Steigerung ist wieder da, auch wenn dazwischen gespeichert wurde", () => {
    const between = { ...plan, ...planPatch(plan, { ...form, sport: "bike_indoor" }, plan) };
    expect(between.lastIncreaseOn).toBeNull();
    expect({ ...between, ...planPatch(between, form, plan) }).toMatchObject({ sport: "run", lastIncreaseOn: "2026-12-21", previousTarget: 2400 });
  });
  it("andere Sportart setzt die Steigerung zurück", () => {
    expect(planPatch(plan, { ...form, sport: "bike_indoor" })).toMatchObject({ lastIncreaseOn: null, previousTarget: null });
  });
  it("Ziel umschalten und zurück bringt die alten Werte wieder", () => {
    const none = switchTarget(form, "none", {});
    expect(none.form).toMatchObject({ targetKind: "none", target: "" });
    const again = switchTarget(none.form, "duration", none.kept);
    expect(runPlanFromForm(again.form)).toEqual(runPlanFromForm(form));
  });
  it("Dauer wird nicht als Distanz übernommen", () => {
    const d = switchTarget(form, "distance", {});
    expect(d.form).toMatchObject({ targetKind: "distance", target: "", increment: "", cap: "" });
    expect(planPatch(plan, d.form)).not.toHaveProperty("targetKind");
  });
  it("Intervalle beginnen mit einer leeren Einheit", () => {
    expect(switchTarget(form, "intervals", {}).form.intervals).toHaveLength(1);
  });
});

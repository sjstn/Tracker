import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../db/db";
import { deleteRunPlan, refInUse } from "../db/schedule";
import type { HrZone, Sport } from "../db/types";
import { Button, Empty, Field, Header, Input, NumberInput, Segments, toast } from "../components/ui";
import { IntervalList, PauseFields } from "../components/IntervalList";
import { useMaxHr } from "../components/useMaxHr";
import { NO_ZONES_HINT, zoneRange } from "../lib/hrZones";
import { progressionReset } from "../lib/endurance";
import { blankRow } from "../lib/intervals";
import { formFromRunPlan, hasNumericTarget, runPlanFromForm, validateRunPlan, type RunPlanForm } from "../lib/runTarget";
import { back, navigate } from "../lib/router";
import { SPORTS, SWIM_STYLES } from "../lib/sports";

const SPORT_OPTIONS = SPORTS.map((s) => [s.id, s.label] as const);
const ZONE_OPTIONS = [["", "keine"], ...([1, 2, 3, 4, 5] as const).map((z) => [`${z}`, `${z}`] as const)] as const;

export function RunPlanEdit({ id }: { id: number }) {
  const plan = useLiveQuery(async () => (await db.runPlans.get(id)) ?? null, [id]);
  const entries = useLiveQuery(() => db.runs.filter((r) => r.runPlanId === id).count(), [id]);
  const maxHr = useMaxHr();
  const [f, setF] = useState<RunPlanForm | null>(null);
  const [tried, setTried] = useState(false);
  useEffect(() => { if (plan && !f) setF(formFromRunPlan(plan)); }, [plan, f]);

  if (plan === undefined) return null;
  if (!plan) return <div><Header title="Ausdauer-Art" onBack /><Empty>Diese Ausdauer-Art gibt es nicht mehr.</Empty></div>;
  if (!f) return null;

  const errors = validateRunPlan(f);
  const shown = tried ? errors : {};
  const set = (patch: Partial<RunPlanForm>) => setF({ ...f, ...patch });
  const swim = f.sport === "swim";
  const save = async () => {
    setTried(true);
    if (Object.keys(errors).length) return;
    const next = runPlanFromForm(f);
    await db.runPlans.update(id, { ...next, ...progressionReset(plan, next) });
    toast("Gespeichert");
    back("routines");
  };
  const remove = async () => {
    const inUse = await refInUse({ kind: "runPlan", id });
    if (!confirm(inUse ? `„${plan.name}“ steckt in deiner Woche und wird dort entfernt. Löschen?` : `„${plan.name}“ löschen?`)) return;
    await deleteRunPlan(id);
    toast("Gelöscht");
    navigate("routines", true);
  };
  const err = (k: keyof RunPlanForm) => shown[k] && <span className="mt-1 block text-xs text-danger">{shown[k]}</span>;
  const unit = f.targetKind === "duration" ? "min" : swim ? "m" : "km";
  const range = f.hrZone && maxHr ? zoneRange(maxHr, Number(f.hrZone) as HrZone) : null;

  return (
    <div>
      <Header title={plan.name} onBack />
      {!!entries && (
        <button type="button" onClick={() => navigate(`endurance/${id}`)}
          className="mb-4 flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 text-left text-sm shadow-sm">
          <span className="flex-1 font-medium">Verlauf ansehen</span>
          <span className="text-soft">{entries} {entries === 1 ? "Einheit" : "Einheiten"} ›</span>
        </button>
      )}
      <div className="grid gap-4">
        <Field label="Name"><Input value={f.name} onChange={(e) => set({ name: e.target.value })} />{err("name")}</Field>

        <Segments label="Sportart" value={f.sport} options={SPORT_OPTIONS} cols={2}
          onChange={(sport: Sport) => set({
            sport, swimStyle: "",
            // Distanzen passen nicht über Sportarten hinweg (km ↔ m), Pace gibt es nur beim Laufen
            ...(f.targetKind === "distance" ? { target: "", increment: "", cap: "" } : {}),
            intervals: f.intervals.map((r) => ({ ...r, dist: "" })),
            ...(sport !== "run" ? { paceFrom: "", paceTo: "" } : {}),
          })} />

        {swim && (
          <Segments label="Stil" value={f.swimStyle} cols={3}
            options={[["", "beim Eintragen"], ...SWIM_STYLES.map((s) => [s.id, s.label] as const)]}
            onChange={(swimStyle) => set({ swimStyle })} />
        )}

        <Segments label="Ziel" value={f.targetKind} options={[["duration", "Dauer"], ["distance", "Distanz"], ["intervals", "Intervalle"], ["none", "keins"]]}
          onChange={(targetKind) => targetKind !== f.targetKind && set({ targetKind, target: "", increment: "", cap: "", incrementType: hasNumericTarget(targetKind) ? f.incrementType : "",
            ...(targetKind === "intervals" && !f.intervals.length ? { intervals: [blankRow()] } : {}) })} />

        {f.targetKind === "intervals" && (
          <>
            <Segments label="Einheiten nach" value={f.intervalBy} options={[["distance", "Distanz"], ["duration", "Zeit"]]} onChange={(intervalBy) => set({ intervalBy })} />
            <div>
              <IntervalList sport={f.sport} rows={f.intervals} only={f.intervalBy} addBy={f.intervalBy} onChange={(intervals) => set({ intervals })} />
              {err("intervals")}
            </div>
            <PauseFields value={f.pause} onChange={(pause) => set({ pause })} />
          </>
        )}

        {hasNumericTarget(f.targetKind) && (
          <Field label={f.targetKind === "duration" ? "Dauer in Minuten" : swim ? "Distanz in Metern" : "Distanz in km"}>
            <NumberInput value={f.target} onChange={(v) => set({ target: v })} decimal={f.targetKind === "distance" && !swim}
              placeholder={f.targetKind === "duration" ? "45" : swim ? "1500" : "10"} className="tnum" />
            {err("target")}
          </Field>
        )}

        <div>
          <Segments label="Pulszone" value={f.hrZone} options={ZONE_OPTIONS} onChange={(hrZone) => set({ hrZone })} />
          {f.hrZone && (
            <span className="mt-1 block text-xs text-soft">
              {range ? `Zone ${f.hrZone}: ${range.min}–${range.max} Schläge/min` : NO_ZONES_HINT}
            </span>
          )}
        </div>

        {f.sport === "run" && (
          <div>
            <span className="mb-1.5 block text-sm font-medium">Pace in min/km <span className="font-normal text-soft">(optional)</span></span>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Input aria-label="Pace von" inputMode="decimal" placeholder="6:15" value={f.paceFrom} onChange={(e) => set({ paceFrom: e.target.value })} className="tnum" />
              <span className="text-soft">–</span>
              <Input aria-label="Pace bis" inputMode="decimal" placeholder="6:45" value={f.paceTo} onChange={(e) => set({ paceTo: e.target.value })} className="tnum" />
            </div>
            {err("paceFrom")}{err("paceTo")}
            <span className="mt-1 block text-xs text-soft">Komma oder Punkt geht auch: 6,15 = 6:15 min/km.</span>
          </div>
        )}

        {hasNumericTarget(f.targetKind) && (
          <div className="grid gap-3">
            <Segments label="Steigerung" value={f.incrementType} options={[["", "keine"], ["fixed", `+ ${unit}`], ["percent", "+ %"]]}
              onChange={(incrementType) => set({ incrementType })} />
            {f.incrementType && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label={f.incrementType === "percent" ? "Schritt in %" : `Schritt in ${unit}`}>
                    <NumberInput value={f.increment} onChange={(v) => set({ increment: v })} decimal={!swim && f.targetKind === "distance" || f.incrementType === "percent"}
                      placeholder={f.incrementType === "percent" ? "10" : f.targetKind === "duration" ? "5" : swim ? "100" : "1"} className="tnum" />
                    {err("increment")}
                  </Field>
                  <Field label={`bis höchstens (${unit})`}>
                    <NumberInput value={f.cap} onChange={(v) => set({ cap: v })} decimal={!swim && f.targetKind === "distance"}
                      placeholder={f.targetKind === "duration" ? "60" : swim ? "2500" : "15"} className="tnum" />
                    {err("cap")}
                  </Field>
                </div>
                <span className="-mt-1 block text-xs text-soft">
                  Schaffst du das Ziel{f.hrZone ? " und bleibst in der Zone" : ""}, steigt es beim nächsten Mal. Höchstens einmal pro Woche.
                </span>
              </>
            )}
          </div>
        )}
      </div>
      <div className="mt-8 grid gap-2">
        <Button variant="plate" onClick={save}>Speichern</Button>
        <Button variant="danger" onClick={remove}>Ausdauer-Art löschen</Button>
      </div>
    </div>
  );
}

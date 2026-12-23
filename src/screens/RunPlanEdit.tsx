import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { db } from "../db/db";
import { deleteRunPlan, refInUse } from "../db/schedule";
import type { HrZone, RunPlan, Sport } from "../db/types";
import { Button, Empty, Field, Header, Input, NumberInput, Segments, toast } from "../components/ui";
import { IntervalList, PauseFields } from "../components/IntervalList";
import { useMaxHr } from "../components/useMaxHr";
import { NO_ZONES_HINT, zoneRange } from "../lib/hrZones";
import { planPatch, switchTarget, type KeptTargets } from "../lib/planAutosave";
import { formFromRunPlan, hasNumericTarget, validateRunPlan, type RunPlanForm } from "../lib/runTarget";
import { back, navigate } from "../lib/router";
import { SPORTS, SWIM_STYLES } from "../lib/sports";

const SPORT_OPTIONS = SPORTS.map((s) => [s.id, s.label] as const);
const ZONE_OPTIONS = [["", "keine"], ...([1, 2, 3, 4, 5] as const).map((z) => [`${z}`, `${z}`] as const)] as const;

export function RunPlanEdit({ id }: { id: number }) {
  const plan = useLiveQuery(async () => (await db.runPlans.get(id)) ?? null, [id]);
  const entries = useLiveQuery(() => db.runs.filter((r) => r.runPlanId === id).count(), [id]);
  const maxHr = useMaxHr();
  const [f, setF] = useState<RunPlanForm | null>(null);
  const [kept, setKept] = useState<KeptTargets>({});
  const opened = useRef<RunPlan | null>(null);
  const [changed, setChanged] = useState(false);
  useEffect(() => { if (plan && !f) { opened.current = plan; setF(formFromRunPlan(plan)); } }, [plan, f]);

  // Speichert kurz nach der letzten Änderung und beim Verlassen
  const unsaved = useRef<RunPlanForm | null>(null);
  const flush = async () => {
    const form = unsaved.current;
    unsaved.current = null;
    if (!form) return;
    try {
      await db.transaction("rw", db.runPlans, async () => {
        const saved = await db.runPlans.get(id);
        if (saved) await db.runPlans.update(id, planPatch(saved, form, opened.current ?? saved));
      });
    } catch { toast("Konnte nicht gespeichert werden."); }
  };
  useEffect(() => {
    if (!unsaved.current) return;
    const t = window.setTimeout(flush, 500);
    return () => window.clearTimeout(t);
  }, [f]);
  // Wird die App direkt nach der Eingabe weggewischt, läuft der Timer nicht mehr
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", flush);
    return () => { document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", flush); flush(); };
  }, [id]);

  if (plan === undefined) return null;
  if (!plan) return <div><Header title="Ausdauer-Art" onBack /><Empty>Diese Ausdauer-Art gibt es nicht mehr.</Empty></div>;
  if (!f) return null;

  const errors = validateRunPlan(f);
  const change = (next: RunPlanForm) => { unsaved.current = next; setChanged(true); setF(next); };
  const set = (patch: Partial<RunPlanForm>) => change({ ...f, ...patch });
  const swim = f.sport === "swim";
  const missing = Object.values(errors)[0];
  const mayLeave = () => !missing || !changed || confirm(`${missing} Bis dahin gilt das bisherige Ziel. Trotzdem verlassen?`);
  const leave = () => { if (mayLeave()) back("trainings"); };
  const remove = async () => {
    const inUse = await refInUse({ kind: "runPlan", id });
    if (!confirm(inUse ? `„${plan.name}“ steckt in deiner Woche und wird dort entfernt. Löschen?` : `„${plan.name}“ löschen?`)) return;
    unsaved.current = null;
    await deleteRunPlan(id);
    toast("Gelöscht");
    navigate("trainings", true);
  };
  const err = (k: keyof RunPlanForm) => errors[k] && <span className="mt-1 block text-xs text-danger">{errors[k]}</span>;
  const unit = f.targetKind === "duration" ? "min" : swim ? "m" : "km";
  const range = f.hrZone && maxHr ? zoneRange(maxHr, Number(f.hrZone) as HrZone) : null;

  return (
    <div>
      <Header title={plan.name} onBack={leave}
        action={<button type="button" onClick={leave} className="min-h-11 px-2 text-sm font-semibold text-plate-ink">Fertig</button>} />
      {!!entries && (
        <button type="button" onClick={() => mayLeave() && navigate(`endurance/${id}`, true)}
          className="mb-4 flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 text-left text-sm shadow-sm">
          <span className="flex-1 font-medium">Verlauf ansehen</span>
          <span className="text-soft">{entries} {entries === 1 ? "Einheit" : "Einheiten"} ›</span>
        </button>
      )}
      <div className="grid gap-4">
        <Field label="Name"><Input value={f.name} onChange={(e) => set({ name: e.target.value })} />{err("name")}</Field>

        <Segments label="Sportart" value={f.sport} options={SPORT_OPTIONS} cols={2}
          onChange={(sport: Sport) => {
            setKept(({ distance: _, ...rest }) => rest);
            // Distanzen passen nicht über Sportarten hinweg (km ↔ m). Pace und Stil bleiben im Formular stehen,
            // gespeichert werden sie nur bei der passenden Sportart
            set({
              sport, ...(f.targetKind === "distance" ? { target: "", increment: "", cap: "" } : {}),
              intervals: f.intervals.map((r) => ({ ...r, dist: "" })),
            });
          }} />

        {swim && (
          <Segments label="Stil" value={f.swimStyle} cols={3}
            options={[["", "beim Eintragen"], ...SWIM_STYLES.map((s) => [s.id, s.label] as const)]}
            onChange={(swimStyle) => set({ swimStyle })} />
        )}

        <Segments label="Ziel" value={f.targetKind} options={[["duration", "Dauer"], ["distance", "Distanz"], ["intervals", "Intervalle"], ["none", "keins"]]}
          onChange={(kind) => { const r = switchTarget(f, kind, kept); setKept(r.kept); change(r.form); }} />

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
      <p className="mt-6 text-center text-xs text-soft" role="status">{missing ? "Das Ziel ist noch nicht gespeichert, es fehlt eine Angabe." : "Änderungen werden automatisch gespeichert."}</p>
      <div className="mt-6 grid gap-2">
        <Button variant="danger" onClick={remove}>Ausdauer-Art löschen</Button>
      </div>
    </div>
  );
}

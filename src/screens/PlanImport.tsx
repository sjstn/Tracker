import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState, type ReactNode } from "react";
import { Marker } from "../components/plan/Marker";
import { WEEKDAYS } from "../components/plan/names";
import { MODES } from "../components/plan/WeekTemplateEditor";
import { saveBackupFile } from "../components/saveBackupFile";
import { useZones } from "../components/useZones";
import { Button, Card, Header, Section, Segments, Select, toast } from "../components/ui";
import { db } from "../db/db";
import { applyPlanImport, PlanImportError, RUNNING_WORKOUT } from "../db/planImport";
import type { Exercise } from "../db/types";
import { fmtInput, fmtMinutes } from "../lib/format";
import {
  canCreateExercise, initialExerciseChoices, matchExercise, parsePlanFile, resolveNames, runPlanFields, sameName, usedExercises,
  type ConflictChoice, type ExerciseChoice, type PlanFile, type PlanRunPlan, type ResolvedName,
} from "../lib/planImport";
import { back } from "../lib/router";
import { describeTarget } from "../lib/runTarget";
import { sportLabel } from "../lib/sports";

/** Trainingsplan aus einer Datei übernehmen: Trainings, Ausdauer-Arten, optional die Musterwoche. Gespeichert wird erst mit „Importieren“. */
export function PlanImport() {
  const data = useLiveQuery(async () => ({
    exercises: await db.exercises.toArray(),
    routines: await db.routines.toArray(),
    runPlans: await db.runPlans.toArray(),
    running: !!(await db.drafts.get("current")),
  }), []);
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [plan, setPlan] = useState<PlanFile | null>(null);
  const [exChoices, setExChoices] = useState<ExerciseChoice[]>([]);
  const [routineChoices, setRoutineChoices] = useState<ConflictChoice[]>([]);
  const [runChoices, setRunChoices] = useState<ConflictChoice[]>([]);
  const [week, setWeek] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!data) return null;

  const check = (t: string) => {
    const r = parsePlanFile(t);
    if (!r.ok) { setErrors(r.errors); setPlan(null); return; }
    setErrors([]);
    setPlan(r.plan);
    setExChoices(initialExerciseChoices(r.plan, data.exercises));
    setRoutineChoices(r.plan.routines.map(() => "copy"));
    setRunChoices(r.plan.runPlans.map(() => "copy"));
    setWeek(false);
  };
  const readFile = async (f?: File) => {
    if (!f) return;
    try { const t = await f.text(); setText(t); check(t); } catch { setErrors(["Die Datei konnte nicht gelesen werden."]); }
  };

  return (
    <div>
      <Header title="Plan importieren" onBack={() => back("trainings")} />
      {data.running && <Notice tone="danger">{RUNNING_WORKOUT}</Notice>}
      {!plan ? (
        <>
          <p className="text-sm text-soft">
            Übernimmt Trainings, Ausdauer-Arten und auf Wunsch die Musterwoche aus einer Plan-Datei (Format „tracker-plan“). Deine Trainings, Läufe, Gewichte und Ziele bleiben, wie sie sind.
          </p>
          <label className="mt-4 flex min-h-12 cursor-pointer items-center justify-center rounded-lg bg-plate px-4 text-sm font-semibold text-white shadow-sm">
            Datei wählen
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <label className="mt-5 block">
            <span className="mb-1.5 block text-sm font-medium">Oder Text einfügen</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} spellCheck={false} autoCapitalize="off" autoCorrect="off"
              placeholder='{ "format": "tracker-plan", "version": 1, … }'
              className="w-full rounded-lg border border-line bg-surface p-3 font-mono text-xs text-ink shadow-sm outline-none placeholder:text-soft/70 focus:border-plate focus:ring-2 focus:ring-plate/30" />
          </label>
          <Button className="mt-2 w-full" disabled={!text.trim()} onClick={() => check(text)}>Prüfen</Button>
          {errors.length > 0 && (
            <Notice tone="danger" title={errors.length === 1 ? "Die Datei passt nicht" : `${errors.length} Fehler in der Datei`}>
              <ul className="grid gap-1">{errors.slice(0, 12).map((e, i) => <li key={i}>{e}</li>)}</ul>
              {errors.length > 12 && <p className="mt-1">… und {errors.length - 12} weitere.</p>}
            </Notice>
          )}
        </>
      ) : (
        <Preview plan={plan} data={data} exChoices={exChoices} setExChoice={(i, c) => setExChoices((xs) => xs.map((x, j) => (j === i ? c : x)))}
          routineChoices={routineChoices} setRoutineChoice={(i, c) => setRoutineChoices((xs) => xs.map((x, j) => (j === i ? c : x)))}
          runChoices={runChoices} setRunChoice={(i, c) => setRunChoices((xs) => xs.map((x, j) => (j === i ? c : x)))}
          week={week} setWeek={setWeek} busy={busy}
          onCancel={() => { setPlan(null); setErrors([]); }}
          onImport={async () => {
            if (busy) return;
            setBusy(true);
            try {
              await applyPlanImport(plan, { exercises: exChoices, routines: routineChoices, runPlans: runChoices, week });
              toast(`„${plan.name}“ importiert`);
              back("trainings");
            } catch (e) {
              toast(e instanceof PlanImportError ? e.message : "Der Import ist fehlgeschlagen. Es wurde nichts geändert.");
            } finally { setBusy(false); }
          }} />
      )}
    </div>
  );
}

function Notice({ tone, title, children }: { tone: "danger" | "info"; title?: string; children: ReactNode }) {
  return (
    <div role={tone === "danger" ? "alert" : undefined}
      className={`mt-4 rounded-xl border p-4 text-sm ${tone === "danger" ? "border-danger/40 bg-danger/5 text-ink" : "border-line bg-surface-2 text-ink"}`}>
      {title && <p className={`mb-1.5 font-semibold ${tone === "danger" ? "text-danger" : ""}`}>{title}</p>}
      {children}
    </div>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? "bg-plate" : "bg-line"}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? "left-[1.375rem]" : "left-0.5"}`} />
    </button>
  );
}

const sets = (warm: number, work: number, reps: [number, number]) => `${warm ? `${warm} Aufw. + ` : ""}${work} × ${reps[0]}–${reps[1]}`;
const runDetail = (p: PlanRunPlan, zones: ReturnType<typeof useZones>) => {
  const base = describeTarget(runPlanFields(p), zones);
  return p.incrementMinutes !== null && p.capMinutes !== null
    ? `${base} · +${fmtInput(p.incrementMinutes)} min bis ${fmtMinutes(p.capMinutes * 60)}` : base;
};

interface Data { exercises: Exercise[]; routines: { id?: number; name: string; order: number }[]; runPlans: { id?: number; name: string; order: number }[]; running: boolean }

function Preview({ plan, data, exChoices, setExChoice, routineChoices, setRoutineChoice, runChoices, setRunChoice, week, setWeek, busy, onCancel, onImport }: {
  plan: PlanFile; data: Data;
  exChoices: ExerciseChoice[]; setExChoice: (i: number, c: ExerciseChoice) => void;
  routineChoices: ConflictChoice[]; setRoutineChoice: (i: number, c: ConflictChoice) => void;
  runChoices: ConflictChoice[]; setRunChoice: (i: number, c: ConflictChoice) => void;
  week: boolean; setWeek: (v: boolean) => void; busy: boolean; onCancel: () => void; onImport: () => void;
}) {
  const zones = useZones();
  const routineNames = resolveNames(plan.routines.map((r) => r.name), routineChoices, data.routines);
  const runNames = resolveNames(plan.runPlans.map((p) => p.name), runChoices, data.runPlans);
  const used = usedExercises(plan);
  const byId = useMemo(() => new Map(data.exercises.map((e) => [e.id!, e])), [data.exercises]);
  const exerciseName = (i: number) => {
    const c = exChoices[i];
    return c?.kind === "existing" ? byId.get(c.id)?.name ?? plan.exercises[i].name : plan.exercises[i].name;
  };
  const newExercises = used.filter((i) => exChoices[i]?.kind === "new").length;
  const replaced = [...routineNames, ...runNames].filter((r) => r.replaceId !== null).map((r) => r.name);
  const missing = used.some((i) => !exChoices[i] || (exChoices[i].kind === "existing" && !byId.has((exChoices[i] as { id: number }).id)));

  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const fresh = (names: ResolvedName[]) => names.filter((r) => r.replaceId === null).length;
  const summary = [
    fresh(routineNames) && count(fresh(routineNames), "Training", "Trainings"),
    fresh(runNames) && count(fresh(runNames), "Ausdauer-Art", "Ausdauer-Arten"),
    newExercises && count(newExercises, "Übung", "Übungen"),
  ].filter(Boolean).join(", ");

  return (
    <>
      <Card className="p-4">
        <p className="text-xs font-medium tracking-wide text-soft uppercase">Plan</p>
        <h2 className="text-lg font-semibold">{plan.name}</h2>
        <p className="mt-1 text-sm text-soft">
          {summary ? `Neu: ${summary}.` : "Nichts Neues."}{replaced.length > 0 && ` Ersetzt: ${replaced.join(", ")}.`}
        </p>
      </Card>

      {plan.notes.length > 0 && (
        <Section title="Hinweise aus der Datei">
          <Card className="p-4">
            <ul className="grid list-disc gap-1.5 pl-4 text-sm">{plan.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
            <p className="mt-3 text-xs text-soft">Nur zum Lesen, sie werden nicht gespeichert.</p>
          </Card>
        </Section>
      )}

      {plan.routines.length > 0 && (
        <Section title="Krafttraining">
          <div className="grid gap-3">
            {plan.routines.map((r, i) => {
              const hit = sameName(r.name, data.routines);
              return (
                <Card key={r.name} className="p-4">
                  <ItemHead kind="routine" name={r.name} state={hit ? routineChoices[i] : "new"} finalName={routineNames[i].name} sub={count(r.exercises.length, "Übung", "Übungen")} />
                  {hit && <Conflict name={hit.name} copy={routineNames[i].replaceId === null ? routineNames[i].name : null} choice={routineChoices[i]} onChange={(c) => setRoutineChoice(i, c)}
                    replaceHint="Übungen und Sätze werden ersetzt. Bisherige Trainings und Gewichtsvorschläge bleiben." />}
                  <ol className="mt-3 grid gap-2 text-sm">
                    {r.exercises.map((x, j) => (
                      <li key={j}>
                        <span className="block">{exerciseName(x.exercise)}</span>
                        <span className="block text-xs text-soft tnum">{sets(x.warmupSets, x.sets, x.reps)} Wdh.{x.incrementKg !== null && ` · +${fmtInput(x.incrementKg)} kg`}</span>
                      </li>
                    ))}
                  </ol>
                </Card>
              );
            })}
          </div>
        </Section>
      )}

      {plan.runPlans.length > 0 && (
        <Section title="Ausdauer">
          <div className="grid gap-3">
            {plan.runPlans.map((p, i) => {
              const hit = sameName(p.name, data.runPlans);
              return (
                <Card key={p.name} className="p-4">
                  <ItemHead kind="runPlan" name={p.name} state={hit ? runChoices[i] : "new"} finalName={runNames[i].name} sub={sportLabel(p.sport)} />
                  <p className="mt-1 text-sm text-soft">{runDetail(p, zones)}</p>
                  {hit && <Conflict name={hit.name} copy={runNames[i].replaceId === null ? runNames[i].name : null} choice={runChoices[i]} onChange={(c) => setRunChoice(i, c)}
                    replaceHint="Ziel und Steigerung werden ersetzt. Bisherige Einheiten bleiben." />}
                </Card>
              );
            })}
          </div>
        </Section>
      )}

      {used.length > 0 && (
        <ExerciseMapping plan={plan} used={used} exercises={data.exercises} choices={exChoices} onChange={setExChoice} />
      )}

      {plan.week && (
        <Section title="Musterwoche">
          <Card className="p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Musterwoche übernehmen</span>
              <Switch label="Musterwoche übernehmen" checked={week} onChange={setWeek} />
            </div>
            <p className="mt-1 text-xs text-soft">
              {week ? "Ersetzt deine bisherige Musterwoche. Erledigte und ausgelassene Termine bleiben." : "Aus: Deine bisherige Woche bleibt, wie sie ist."}
            </p>
            <ul className={`mt-3 grid gap-1.5 text-sm ${week ? "" : "opacity-50"}`}>
              {plan.week.days.map((day, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-7 shrink-0 font-medium text-soft">{WEEKDAYS[i]}</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    {day.length ? day.map((ref, j) => {
                      const idx = (ref.kind === "routine" ? plan.routines : plan.runPlans).findIndex((x) => x.name === ref.name);
                      const name = (ref.kind === "routine" ? routineNames : runNames)[idx]?.name ?? ref.name;
                      return <span key={j} className="inline-flex items-center gap-1.5"><Marker kind={ref.kind} status="planned" />{name}</span>;
                    }) : <span className="text-soft">Ruhetag</span>}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-soft">
              {MODES.find(([m]) => m === plan.week!.shiftMode)?.[1]}: {MODES.find(([m]) => m === plan.week!.shiftMode)?.[2]}
            </p>
          </Card>
        </Section>
      )}

      <Section title="Übernehmen">
        <p className="mb-3 text-sm text-soft">Bis hierhin ist nichts gespeichert. Speicher vorher am besten eine Sicherung, dann kommst du jederzeit zurück.</p>
        <div className="grid gap-2">
          <Button onClick={saveBackupFile}>Sicherung speichern</Button>
          <Button variant="plate" disabled={busy || data.running || missing} onClick={onImport}>{busy ? "Wird importiert …" : "Importieren"}</Button>
          <Button variant="ghost" onClick={onCancel}>Andere Datei</Button>
        </div>
      </Section>
    </>
  );
}

function ItemHead({ kind, name, state, finalName, sub }: { kind: "routine" | "runPlan"; name: string; state: "new" | ConflictChoice; finalName: string; sub: string }) {
  const badge = state === "new" ? "Neu" : state === "replace" ? "Ersetzt" : "Kopie";
  return (
    <div className="flex items-center gap-2">
      <Marker kind={kind} status="planned" />
      <span className="min-w-0 flex-1 text-sm font-semibold">{state === "copy" ? finalName : name}<span className="font-normal text-soft"> · {sub}</span></span>
      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${state === "replace" ? "bg-danger/10 text-danger" : "bg-surface-2 text-soft"}`}>{badge}</span>
    </div>
  );
}

function Conflict({ name, copy, choice, onChange, replaceHint }: { name: string; copy: string | null; choice: ConflictChoice; onChange: (c: ConflictChoice) => void; replaceHint: string }) {
  return (
    <div className="mt-3">
      <Segments label={`„${name}“ gibt es schon`} value={choice} onChange={onChange} options={[["copy", "Als Kopie anlegen"], ["replace", "Ersetzen"]]} />
      <p className="mt-1.5 text-xs text-soft">{choice === "copy" ? `Wird als „${copy}“ angelegt, das vorhandene bleibt unverändert.` : replaceHint}</p>
    </div>
  );
}

function ExerciseMapping({ plan, used, exercises, choices, onChange }: {
  plan: PlanFile; used: number[]; exercises: Exercise[]; choices: ExerciseChoice[]; onChange: (i: number, c: ExerciseChoice) => void;
}) {
  const [showExact, setShowExact] = useState(false);
  const options = useMemo(() => [...exercises]
    .sort((a, b) => a.name.localeCompare(b.name, "de"))
    .map((e) => [String(e.id), `${e.name} · ${e.muscleGroup}`] as [string, string]), [exercises]);
  // Gleicher Name gefunden: eingeklappt, sonst (Alias, neu, geändert) offen zum Prüfen
  const exact = used.filter((i) => {
    const m = matchExercise(plan.exercises[i], exercises);
    return m && m.via === null && choices[i]?.kind === "existing" && (choices[i] as { id: number }).id === m.id;
  });
  const check = used.filter((i) => !exact.includes(i));
  const row = (i: number) => {
    const ex = plan.exercises[i];
    const m = matchExercise(ex, exercises);
    const c = choices[i];
    const value = c?.kind === "existing" ? String(c.id) : "new";
    const status = c?.kind === "new" ? `Wird neu angelegt (${ex.muscleGroup})`
      : m && c?.kind === "existing" && c.id === m.id ? (m.via ? `Gefunden über „${m.via}“` : "Gleicher Name gefunden")
      : "Von dir zugeordnet";
    return (
      <li key={i} className="py-3 first:pt-0 last:pb-0">
        <p className="text-sm font-semibold">{ex.name}</p>
        <p className="mb-2 text-xs text-soft">{status}</p>
        <Select aria-label={`Zuordnung für ${ex.name}`} value={value}
          onChange={(v) => onChange(i, v === "new" ? { kind: "new" } : { kind: "existing", id: Number(v) })}
          options={[...(canCreateExercise(ex, exercises) ? [["new", `Neu anlegen: ${ex.name} (${ex.muscleGroup})`] as [string, string]] : []), ...options]} />
      </li>
    );
  };
  return (
    <Section title="Übungen zuordnen">
      <p className="mb-3 text-sm text-soft">Jede Übung wird einmal zugeordnet, auch wenn sie in mehreren Trainings steht. Vorhandene Übungen bleiben unverändert.</p>
      {check.length > 0 && <Card className="p-4"><ul className="divide-y divide-line">{check.map(row)}</ul></Card>}
      {exact.length > 0 && (
        <Card className="mt-3">
          <button type="button" aria-expanded={showExact} onClick={() => setShowExact(!showExact)}
            className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-sm font-medium">
            <span>{exact.length} {exact.length === 1 ? "Übung" : "Übungen"} mit gleichem Namen gefunden</span>
            <span className="text-soft">{showExact ? "▴" : "▾"}</span>
          </button>
          {showExact && <ul className="divide-y divide-line border-t border-line p-4">{exact.map(row)}</ul>}
        </Card>
      )}
    </Section>
  );
}

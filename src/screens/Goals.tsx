import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../db/db";
import type { Goal, GoalKind, Sport } from "../db/types";
import { Button, Card, Empty, Field, Header, Input, NumberInput, Section, Segments, Select, Sheet, toast } from "../components/ui";
import { clock, fmtInput, num } from "../lib/format";
import { evaluateGoal, goalStartValue, parseDuration, sortGoals, SPORT_OPTIONS, type GoalData, type GoalState } from "../lib/goals";
import { navigate } from "../lib/router";
import { sportLabel } from "../lib/sports";
import { useToday } from "../lib/useToday";

async function loadGoalData(): Promise<GoalData> {
  const [exercises, sets, runs, bodyweight] = await Promise.all([db.exercises.toArray(), db.loggedSets.toArray(), db.runs.toArray(), db.bodyweight.toArray()]);
  return { exercises, sets, runs, bodyweight };
}

/** Ziele mit Stand, offene nach Fortschritt, erreichte danach. */
export function useGoals(today: string) {
  return useLiveQuery(async () => {
    const [goals, data] = await Promise.all([db.goals.toArray(), loadGoalData()]);
    return { ...sortGoals(goals.map((goal) => ({ goal, state: evaluateGoal(goal, data, today) }))), data };
  }, [today]);
}

export function GoalCard({ state, onClick }: { state: GoalState; onClick?: () => void }) {
  const done = !!state.reachedOn;
  return (
    <button type="button" onClick={onClick} className="w-full text-left">
      <Card className="p-3">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 font-semibold">{state.title}</span>
          {done ? <span className="text-sm font-semibold text-ok">✓</span> : <span className="text-sm text-soft tnum">{Math.round(state.progress * 100)} %</span>}
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className={`h-full rounded-full ${done ? "bg-ok" : "bg-plate"}`} style={{ width: `${Math.max(state.progress * 100, state.current === null ? 0 : 3)}%` }} />
        </div>
        {!done && <p className="mt-1.5 text-xs text-soft tnum">Stand {state.currentText} · Ziel {state.targetText}</p>}
        <p className="mt-1 text-sm text-soft">{state.hint}</p>
      </Card>
    </button>
  );
}

/** Startseite: offene Ziele, höchstens zwei. */
export function HomeGoals({ today }: { today: string }) {
  const goals = useGoals(today);
  if (!goals?.open.length) return null;
  return (
    <Section title="Ziele" action={<button type="button" className="text-sm font-semibold text-plate-ink" onClick={() => navigate("goals")}>Alle</button>}>
      <div className="grid gap-2">
        {goals.open.slice(0, 2).map(({ goal, state }) => <GoalCard key={goal.id} state={state} onClick={() => navigate("goals")} />)}
      </div>
    </Section>
  );
}

export function Goals() {
  const today = useToday();
  const goals = useGoals(today);
  const [edit, setEdit] = useState<Goal | "new" | null>(null);
  if (!goals) return null;
  return (
    <div>
      <Header title="Ziele" onBack action={<button type="button" onClick={() => setEdit("new")} className="min-h-11 px-3 text-sm font-semibold text-plate-ink">Neu</button>} />
      <p className="text-sm text-soft">Setz dir ein konkretes Ziel. Die App rechnet aus deinen Einträgen, wo du stehst und wie lange es bei deinem Tempo noch dauert.</p>
      <Section title="Offen">
        {goals.open.length ? (
          <div className="grid gap-2">{goals.open.map(({ goal, state }) => <GoalCard key={goal.id} state={state} onClick={() => setEdit(goal)} />)}</div>
        ) : (
          <>
            <Empty>Noch kein offenes Ziel, z. B. „5 km unter 25 min“ oder „100 kg Bankdrücken“.</Empty>
            <Button variant="plate" className="mt-3 w-full" onClick={() => setEdit("new")}>Ziel setzen</Button>
          </>
        )}
      </Section>
      {goals.done.length > 0 && (
        <Section title="Erreicht">
          <div className="grid gap-2">{goals.done.map(({ goal, state }) => <GoalCard key={goal.id} state={state} onClick={() => setEdit(goal)} />)}</div>
        </Section>
      )}
      <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Neues Ziel" : "Ziel bearbeiten"}>
        {edit !== null && <GoalForm key={edit === "new" ? "new" : edit.id} goal={edit === "new" ? null : edit} data={goals.data} today={today} onDone={() => setEdit(null)} />}
      </Sheet>
    </div>
  );
}

const KINDS: [GoalKind, string][] = [["lift", "Kraft"], ["time", "Zeit"], ["distance", "Distanz"], ["bodyweight", "Gewicht"]];

function GoalForm({ goal, data, today, onDone }: { goal: Goal | null; data: GoalData; today: string; onDone: () => void }) {
  const [kind, setKind] = useState<GoalKind>(goal?.kind ?? "lift");
  // Übungen mit Einträgen zuerst
  const trained = new Set(data.sets.map((s) => s.exerciseId));
  const exercises = [...data.exercises].sort((a, b) => Number(trained.has(b.id!)) - Number(trained.has(a.id!)) || a.name.localeCompare(b.name, "de"));
  const [exerciseId, setExerciseId] = useState(String(goal?.exerciseId ?? exercises[0]?.id ?? ""));
  const [weight, setWeight] = useState(fmtInput(goal?.weight));
  const [reps, setReps] = useState(String(goal?.reps ?? 1));
  const [sport, setSport] = useState<Sport>(goal?.sport ?? "run");
  const swim = sport === "swim";
  const [dist, setDist] = useState(goal?.km ? fmtInput(swim ? Math.round(goal.km * 1000) : goal.km) : "");
  const [time, setTime] = useState(goal?.seconds ? clock(goal.seconds) : "");
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");

  const save = async () => {
    const km = swim ? num(dist) / 1000 : num(dist);
    const g: Goal = {
      kind, exerciseId: null, sport: null, km: null, seconds: null, weight: null, reps: null,
      startValue: null, createdOn: goal?.createdOn ?? today, deadline: deadline || null,
    };
    if (kind === "lift") {
      if (!exerciseId || !(num(weight) > 0)) { toast("Wähl eine Übung und trag das Zielgewicht ein."); return; }
      Object.assign(g, { exerciseId: Number(exerciseId), weight: num(weight), reps: Math.max(1, Math.round(num(reps) || 1)) });
    } else if (kind === "time" || kind === "distance") {
      if (!(km > 0)) { toast("Trag die Distanz ein."); return; }
      const sec = parseDuration(time);
      if (kind === "time" && !(sec > 0)) { toast("Trag die Zielzeit ein, z. B. 25:00."); return; }
      Object.assign(g, { sport, km, seconds: kind === "time" ? sec : null });
    } else {
      if (!(num(weight) > 20 && num(weight) < 400)) { toast("Trag dein Zielgewicht in kg ein, z. B. 78."); return; }
      g.weight = num(weight);
    }
    // Startpunkt des Balkens: beim Anlegen der aktuelle Stand; bei unveränderter Art bleibt er
    g.startValue = goal && goal.kind === kind && goal.startValue !== null ? goal.startValue : goalStartValue(g, data, today);
    if (goal?.id) await db.goals.put({ ...g, id: goal.id });
    else await db.goals.add(g);
    toast(goal ? "Ziel gespeichert" : "Ziel gesetzt");
    onDone();
  };
  const remove = async () => {
    if (!goal?.id || !confirm("Dieses Ziel löschen?")) return;
    await db.goals.delete(goal.id);
    toast("Ziel gelöscht");
    onDone();
  };

  return (
    <div className="grid gap-4 pb-2">
      <Segments label="Art" value={kind} onChange={setKind} options={KINDS} />
      {kind === "lift" && (
        <>
          <Field label="Übung"><Select value={exerciseId} onChange={setExerciseId} options={exercises.map((e) => [String(e.id), e.name])} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Gewicht (kg)"><NumberInput value={weight} onChange={setWeight} placeholder="100" /></Field>
            <Field label="Wiederholungen"><NumberInput value={reps} onChange={setReps} decimal={false} /></Field>
          </div>
        </>
      )}
      {(kind === "time" || kind === "distance") && (
        <>
          <Field label="Sportart"><Select value={sport} onChange={(v) => setSport(v as Sport)} options={SPORT_OPTIONS.map((s) => [s, sportLabel(s)])} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={swim ? "Distanz (m)" : "Distanz (km)"}><NumberInput value={dist} onChange={setDist} decimal={!swim} placeholder={swim ? "1500" : "5"} /></Field>
            {kind === "time" && <Field label="Unter (Zeit)"><Input value={time} onChange={(e) => setTime(e.target.value)} inputMode="numeric" placeholder="25:00" /></Field>}
          </div>
          {kind === "time" && <p className="-mt-2 text-xs text-soft">Längere Einheiten werden auf die Strecke umgerechnet, Intervalle zählen nicht.</p>}
        </>
      )}
      {kind === "bodyweight" && (
        <Field label="Zielgewicht (kg)"><NumberInput value={weight} onChange={setWeight} placeholder="78" /></Field>
      )}
      <Field label="Bis (optional)"><Input type="date" min={today} value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
      <Button variant="plate" onClick={save}>{goal ? "Speichern" : "Ziel setzen"}</Button>
      {goal && <Button variant="danger" onClick={remove}>Ziel löschen</Button>}
    </div>
  );
}

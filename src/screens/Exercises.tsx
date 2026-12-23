import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { db, MUSCLE_GROUPS } from "../db/db";
import { exerciseInUse } from "../db/repo";
import type { Exercise } from "../db/types";
import { Button, Card, Empty, Header, Input, Section, Select, toast } from "../components/ui";
import { LineChart } from "../components/LineChart";
import { fmt, niceDate } from "../lib/format";
import { estimatedOneRepMax } from "../lib/progression";
import { splitExercises } from "../lib/progress";
import { navigate } from "../lib/router";
import { ProgressPage } from "./Progress";
import { BufferedText } from "./Routines";

export function Exercises() {
  const exercises = useLiveQuery(() => db.exercises.toArray(), []);
  // Letztes Training und schwerster Arbeitssatz je Übung
  const stats = useLiveQuery(async () => {
    const m = new Map<number, { last: string; best: number }>();
    for (const s of await db.loggedSets.toArray()) {
      const o = m.get(s.exerciseId);
      m.set(s.exerciseId, { last: o && o.last > s.performedAt ? o.last : s.performedAt, best: Math.max(o?.best ?? 0, s.isWarmup ? 0 : s.weight) });
    }
    return m;
  }, []);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [newGroup, setNewGroup] = useState<string>(MUSCLE_GROUPS[0]);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const hits = (exercises ?? []).filter((e) => (!t || e.name.toLowerCase().includes(t)) && (!group || e.muscleGroup === group));
    return splitExercises(hits, new Map([...(stats ?? [])].map(([id, s]) => [id, s.last])));
  }, [exercises, stats, q, group]);
  if (!exercises || !stats) return null;

  const exact = exercises.some((e) => e.name.toLowerCase() === q.trim().toLowerCase());
  const create = async () => {
    const id = await db.exercises.add({ name: q.trim(), muscleGroup: newGroup, custom: true });
    setQ("");
    toast("Übung angelegt");
    navigate(`exercise/${id}`);
  };

  const rows = (items: Exercise[]) => (
    <Card><ul className="divide-y divide-line">
      {items.map((e) => {
        const st = stats.get(e.id!);
        return (
          <li key={e.id}>
            <button type="button" onClick={() => navigate(`exercise/${e.id}`)} className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface-2/60">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{e.name}</span>
                {st && <span className="block text-xs text-soft tnum">zuletzt {niceDate(st.last)}{st.best > 0 ? ` · Bestwert ${fmt(st.best, 2)} kg` : ""}</span>}
              </span>
              <span className="text-xs text-soft">{e.custom ? "eigene · " : ""}{e.muscleGroup}</span>
            </button>
          </li>
        );
      })}
    </ul></Card>
  );

  return (
    <ProgressPage tab="exercises">
      <div className="grid grid-cols-[1fr_8.5rem] gap-2">
        <Input type="search" placeholder="Suchen oder neu anlegen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Übungen durchsuchen" />
        <Select aria-label="Nach Muskelgruppe filtern" value={group} onChange={setGroup} options={[["", "Alle"], ...MUSCLE_GROUPS.map((g) => [g, g] as [string, string])]} />
      </div>
      {q.trim() && !exact && (
        <div className="mt-3 rounded-xl border border-line bg-surface p-3 shadow-sm">
          <p className="mb-2 text-sm text-soft">„{q.trim()}“ als eigene Übung anlegen</p>
          <div className="flex gap-2">
            <div className="flex-1"><Select aria-label="Muskelgruppe" value={newGroup} onChange={setNewGroup} options={MUSCLE_GROUPS.map((g) => [g, g])} /></div>
            <Button variant="plate" onClick={create}>Anlegen</Button>
          </div>
        </div>
      )}
      {list.trained.length > 0 && <Section title="Deine Übungen">{rows(list.trained)}</Section>}
      {list.rest.length > 0 && <Section title={list.trained.length ? "Weitere Übungen" : "Alle Übungen"}>{rows(list.rest)}</Section>}
      {!list.trained.length && !list.rest.length && !q && <div className="mt-4"><Empty>Keine Übungen in dieser Gruppe.</Empty></div>}
    </ProgressPage>
  );
}

export function ExerciseDetail({ id }: { id: number }) {
  const exercise = useLiveQuery(() => db.exercises.get(id), [id]);
  const sessions = useLiveQuery(async () => {
    const sets = (await db.loggedSets.where("exerciseId").equals(id).toArray()).filter((s) => !s.isWarmup);
    const by = new Map<number, typeof sets>();
    sets.forEach((s) => by.set(s.workoutSessionId, [...(by.get(s.workoutSessionId) ?? []), s]));
    return [...by.entries()].map(([sid, ss]) => {
      ss.sort((a, b) => a.slotNumber - b.slotNumber);
      const top = Math.max(...ss.map((s) => s.weight));
      const e1rm = Math.max(...ss.map((s) => estimatedOneRepMax(s.weight, s.reps)));
      return { sid, date: ss[0].performedAt, sets: ss, top, e1rm, volume: ss.reduce((t, s) => t + s.weight * s.reps, 0) };
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, [id]);
  const [metric, setMetric] = useState<"top" | "e1rm">("top");

  if (exercise === undefined || !sessions) return null;
  if (!exercise) return <div><Header title="Übung" onBack /><Empty>Diese Übung gibt es nicht mehr.</Empty></div>;

  const best = sessions.reduce((b, s) => Math.max(b, s.top), 0);
  const bestE1rm = sessions.reduce((b, s) => Math.max(b, s.e1rm), 0);
  const points = [...sessions].reverse().map((s) => ({ date: s.date, value: Math.round((metric === "top" ? s.top : s.e1rm) * 10) / 10 }));

  const remove = async () => {
    if (await exerciseInUse(id)) { toast("Die Übung steckt in einem Plan oder Training und bleibt deshalb erhalten."); return; }
    if (!confirm(`„${exercise.name}“ löschen?`)) return;
    await db.exercises.delete(id);
    navigate("exercises", true);
  };

  return (
    <div>
      <Header title={exercise.name} onBack />
      <p className="text-sm text-soft">{exercise.muscleGroup}{exercise.custom ? ", eigene Übung" : ""}</p>

      {sessions.length ? (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Card className="p-3"><span className="block text-xs font-medium text-soft">Bestwert</span><b className="mt-0.5 block text-lg font-semibold tracking-tight text-plate-ink tnum">{fmt(best, 2)} kg</b></Card>
            <Card className="p-3"><span className="block text-xs font-medium text-soft">gesch. 1RM</span><b className="mt-0.5 block text-lg font-semibold tracking-tight tnum">{fmt(bestE1rm, 1)} kg</b></Card>
            <Card className="p-3"><span className="block text-xs font-medium text-soft">Trainings</span><b className="mt-0.5 block text-lg font-semibold tracking-tight tnum">{sessions.length}</b></Card>
          </div>
          <Section title="Verlauf" action={
            <div className="flex gap-0.5 rounded-lg bg-surface-2 p-0.5 text-xs font-medium" role="group" aria-label="Kennzahl">
              {(["top", "e1rm"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)}
                  className={`rounded-md px-2.5 py-1.5 ${metric === m ? "bg-surface shadow-sm" : "text-soft"}`}>{m === "top" ? "Schwerster Satz" : "1RM"}</button>
              ))}
            </div>}>
            <Card className="p-3"><LineChart points={points} unit="kg" /></Card>
          </Section>
          <Section title="Alle Trainings">
            <Card><ul className="divide-y divide-line">
              {sessions.map((s) => (
                <li key={s.sid}>
                  <button type="button" onClick={() => navigate(`session/${s.sid}`)} className="w-full px-4 py-2.5 text-left hover:bg-surface-2/60">
                    <span className="block text-xs text-soft">{niceDate(s.date)}</span>
                    <span className="text-sm font-medium tnum">{s.sets.map((x) => `${fmt(x.weight, 2)}×${x.reps}`).join("  ")}</span>
                  </button>
                </li>
              ))}
            </ul></Card>
          </Section>
        </>
      ) : (
        <div className="mt-4"><Empty>Noch nicht trainiert. Nach dem ersten Training siehst du hier Bestwert und Verlauf.</Empty></div>
      )}

      {exercise.custom && (
        <Section title="Bearbeiten">
          <div className="grid gap-3">
            <BufferedText label="Name" value={exercise.name} onCommit={(v) => v.trim() && db.exercises.update(id, { name: v.trim() })} />
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Muskelgruppe</span>
              <Select value={exercise.muscleGroup} onChange={(v) => db.exercises.update(id, { muscleGroup: v })} options={MUSCLE_GROUPS.map((g) => [g, g])} />
            </label>
            <Button variant="danger" onClick={remove}>Übung löschen</Button>
          </div>
        </Section>
      )}
    </div>
  );
}

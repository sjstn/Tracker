import { useLiveQuery } from "dexie-react-hooks";
import { db, getSettings } from "../db/db";
import { startWorkout } from "../db/repo";
import { BackupCard } from "../components/BackupCard";
import { PullToRefresh } from "../components/PullToRefresh";
import { WeekStrip } from "../components/WeekStrip";
import { WeekSetupCard } from "../components/setup/WeekSetupCard";
import { NextUp, TodayPlan } from "../components/plan/TodayPlan";
import { Button, Empty, Section } from "../components/ui";
import { backupReminder } from "../lib/backup";
import { parseDay } from "../lib/format";
import { mondayOf } from "../lib/weeks";
import { navigate } from "../lib/router";
import { useToday } from "../lib/useToday";
import { HistoryList } from "./History";
import { CoachCard } from "../components/coach/CoachCard";
import { HomeGoals } from "./Goals";
import { GarminCard } from "../components/GarminCard";

export function Home() {
  const today = useToday();
  const data = useLiveQuery(async () => {
    const [routines, draft, settings, sessions, runs] = await Promise.all([
      db.routines.orderBy("order").toArray(), db.drafts.get("current"), getSettings(), db.sessions.count(), db.runs.count(),
    ]);
    return { routines, draft, settings, entries: sessions + runs };
  }, []);

  if (!data) return null;
  const { routines, draft, settings, entries } = data;
  const backupText = draft ? null : backupReminder(settings, entries, today);
  const planActive = settings.weekTemplate.some((d) => d.length > 0);

  const begin = async (routineId: number | null) => {
    if (draft) { navigate("workout"); return; }
    await startWorkout(routineId);
    navigate("workout");
  };

  return (
    <div>
      <PullToRefresh />
      {settings.name && <p className="mt-6 -mb-6 text-sm text-soft">Hallo, {settings.name}</p>}
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">
        {parseDay(today).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}
      </h1>

      {draft ? (
        <button type="button" onClick={() => navigate("workout")}
          className="mt-5 flex w-full items-center justify-between rounded-xl bg-plate px-4 py-4 text-left text-white shadow-sm">
          <span>
            <span className="block text-base font-semibold">Training läuft</span>
            <span className="text-sm opacity-85">{draft.routineName ?? "Freies Training"}, seit {new Date(draft.startedAt).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr</span>
          </span>
          <span className="font-semibold">Weiter</span>
        </button>
      ) : null}

      {planActive ? (
        <TodayPlan today={today} running={draft ? draft.planItemId ?? null : undefined} />
      ) : draft ? null : (
        <>
          {!settings.weekCardHidden && <WeekSetupCard />}
          <Section title="Training starten">
            <div className="grid gap-2">
              {routines.map((r) => (
                <Button key={r.id} variant="plate" className="justify-between! text-base" onClick={() => begin(r.id!)}>{r.name}<span aria-hidden className="opacity-80">›</span></Button>
              ))}
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => begin(null)}>Freies Training</Button>
                <Button onClick={() => navigate("run")}>Ausdauer eintragen</Button>
              </div>
              {!routines.length && <p className="text-sm text-soft">Leg unter „Pläne“ → „Trainings“ dein erstes Trainingsprogramm an, dann startest du es hier mit einem Tipp und bekommst Gewichtsvorschläge.</p>}
            </div>
          </Section>
        </>
      )}

      {!draft && <GarminCard />}
      <WeekStrip key={mondayOf(today)} today={today} planActive={planActive} />
      {planActive && <NextUp today={today} />}
      <CoachCard today={today} />
      <HomeGoals today={today} />

      {backupText && <BackupCard text={backupText} />}

      <Section title="Zuletzt" action={<button type="button" className="text-sm font-semibold text-plate-ink" onClick={() => navigate("history")}>Alle</button>}>
        <HistoryList limit={4} empty={<Empty>Noch nichts eingetragen. Nach dem ersten Training füllt sich die Woche.</Empty>} />
      </Section>
    </div>
  );
}

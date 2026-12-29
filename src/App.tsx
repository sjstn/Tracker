import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef } from "react";
import { db, getSettings, requestPersistence } from "./db/db";
import { applyAppearance } from "./lib/appearance";
import { Toaster, toast } from "./components/ui";
import { ensureHorizon } from "./db/schedule";
import { useToday } from "./lib/useToday";
import { navigate, useRoute } from "./lib/router";
import { Home } from "./screens/Home";
import { History, SessionDetail } from "./screens/History";
import { Routines, RoutineEdit } from "./screens/Routines";
import { Exercises, ExerciseDetail } from "./screens/Exercises";
import { EnduranceDetail, EnduranceOverview } from "./screens/Endurance";
import { SettingsPage } from "./screens/Settings";
import { Trainings } from "./screens/Trainings";
import { Workout } from "./screens/Workout";
import { RunForm } from "./screens/RunForm";
import { RunPlanEdit } from "./screens/RunPlanEdit";
import { Profile } from "./screens/Profile";
import { Week } from "./screens/Week";
import { isAppEmpty } from "./db/setup";
import { Setup } from "./screens/Setup";
import { Tour } from "./screens/Tour";
import { Coach } from "./screens/Coach";
import { Calendar } from "./screens/Calendar";
import { Goals } from "./screens/Goals";
import { FitImport } from "./screens/FitImport";
import { PlanImport } from "./screens/PlanImport";

const TABS = [
  ["home", "Start"], ["routines", "Pläne"], ["history", "Fortschritt"], ["profile", "Ich"],
] as const;
// Welcher Tab bei Unterseiten hervorgehoben wird
const PARENT: Record<string, string> = { settings: "profile", trainings: "routines", routine: "routines", exercises: "history", exercise: "history", endurance: "history", session: "history", run: "home", runplan: "routines", week: "home", coach: "home", calendar: "history", goals: "profile", import: "history", planimport: "routines" };

export function App() {
  const { name, params } = useRoute();
  const draft = useLiveQuery(() => db.drafts.get("current"), []);
  const id = params.id ? Number(params.id) : undefined;

  const settings = useLiveQuery(() => getSettings(), []);

  useEffect(() => { requestPersistence(); }, []);
  useEffect(() => { if (settings) applyAppearance(settings); }, [settings?.accent, settings?.theme]);
  const today = useToday();
  useEffect(() => { ensureHorizon(today).catch(() => toast("Wochenplan konnte nicht geladen werden.")); }, [today]);

  // Leere App: Assistent einmal automatisch öffnen
  const setupChecked = useRef(false);
  useEffect(() => {
    if (!settings || setupChecked.current) return;
    setupChecked.current = true;
    if (settings.setupSeen || name === "setup") return;
    isAppEmpty().then((empty) => { if (empty) navigate("setup", true); }).catch(() => {});
  }, [settings, name]);

  let screen;
  switch (name) {
    case "workout": screen = <Workout />; break;
    case "routines": screen = <Routines />; break;
    case "trainings": screen = <Trainings />; break;
    case "routine": screen = <RoutineEdit id={id!} key={id} />; break;
    case "runplan": screen = <RunPlanEdit id={id!} key={id} />; break;
    case "exercises": screen = <Exercises />; break;
    case "exercise": screen = <ExerciseDetail id={id!} key={id} />; break;
    case "history": screen = <History filter={params.filter} />; break;
    case "endurance": screen = id ? <EnduranceDetail id={id} key={id} /> : <EnduranceOverview />; break;
    case "session": screen = <SessionDetail id={id!} key={id} />; break;
    case "run": screen = <RunForm id={id} itemId={params.item} planId={Number(params.plan) || undefined} key={id ?? params.item ?? params.plan ?? "new"} />; break;
    case "settings": screen = <SettingsPage page={params.id} key={params.id} />; break;
    case "profile": screen = <Profile />; break;
    case "week": screen = <Week />; break;
    case "goals": screen = <Goals />; break;
    case "import": screen = <FitImport garmin={params.garmin === "1"} key={params.garmin ?? ""} />; break;
    case "planimport": screen = <PlanImport />; break;
    case "calendar": screen = <Calendar day={params.day} />; break;
    case "coach": screen = <Coach week={params.week} plan={params.plan === "1"} key={`${params.week ?? ""}${params.plan ?? ""}`} />; break;
    case "setup": screen = <Setup startAt={params.step} key={params.step ?? "all"} />; break;
    case "tour": screen = <Tour from={params.from} />; break;
    default: screen = <Home />;
  }
  // Einen gespeicherten Eintrag öffnet man aus dem Fortschritt, einen neuen vom Start
  const active = name === "run" && id ? "history" : name === "coach" && params.plan ? "routines" : PARENT[name] ?? name;
  const hideNav = name === "workout" || name === "setup" || name === "tour";
  useEffect(() => { document.documentElement.dataset.nav = hideNav ? "off" : "on"; }, [hideNav]);

  return (
    <>
      <div id="scroller" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <main className={`mx-auto max-w-xl px-4 ${name === "setup" || name === "tour" ? "h-full pb-0" : name === "workout" ? "flex min-h-full flex-col pb-0" : "pb-6"}`}>{screen}</main>
      </div>
      {!hideNav && (
        <nav aria-label="Hauptnavigation" className="shrink-0 border-t border-line bg-surface"
          // Wie die iOS-Tab-Leiste: Beschriftung knapp über dem Home-Balken, nicht den vollen Sicherheitsabstand darunter
          style={{ paddingBottom: "max(0.5rem, calc(var(--safe-bottom) - 1.125rem))" }}>
          {draft && name !== "home" && (
            <button type="button" onClick={() => navigate("workout")}
              className="flex w-full items-center justify-between bg-plate px-4 py-2 text-sm font-semibold text-white">
              <span>Training läuft: {draft.routineName ?? "Freies Training"}</span><span>Weiter</span>
            </button>
          )}
          <div className="mx-auto grid max-w-xl grid-cols-4">
            {TABS.map(([r, label]) => (
              <button key={r} type="button" aria-current={active === r ? "page" : undefined} onClick={() => navigate(r)}
                className={`min-h-12 border-t-2 text-sm font-medium ${active === r ? "border-plate text-plate-ink font-semibold" : "border-transparent text-soft"}`}>
                {label}
              </button>
            ))}
          </div>
        </nav>
      )}
      <Toaster />
    </>
  );
}

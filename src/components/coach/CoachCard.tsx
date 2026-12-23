import { useCoach } from "../../db/coach";
import { saveSettings } from "../../db/db";
import { addDays, weekdayIndex } from "../../lib/days";
import { navigate } from "../../lib/router";
import { useToday } from "../../lib/useToday";
import { mondayOf } from "../../lib/weeks";
import { Card, toast } from "../ui";
import { HintList, summaryLine } from "./CoachParts";

const more = (n: number) => (n === 1 ? "1 weiterer Hinweis" : `${n} weitere Hinweise`);

/** Startseite: wichtigster Hinweis der Woche; montags einmal der Rückblick auf die Vorwoche. */
export function CoachCard({ today }: { today: string }) {
  const monday = mondayOf(today);
  const lastMonday = addDays(monday, -7);
  const view = useCoach("week", monday, today);
  const last = useCoach("week", lastMonday, today);
  if (!view || !last || !view.settings.coachEnabled || !view.hasData) return null;

  const lastHadEntries = last.input.actual.strength + last.input.actual.enduranceSec > 0;
  if (weekdayIndex(today) === 0 && lastHadEntries && view.settings.coachRecapSeen !== monday) {
    return (
      <Card className="mt-5 p-4">
        <div className="flex items-start gap-2">
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate(`coach?week=${lastMonday}`)}>
            <p className="font-semibold">Rückblick auf letzte Woche</p>
            <p className="mt-0.5 text-sm text-soft">{summaryLine(last.input, last.targets)}</p>
            <p className="mt-1 text-sm">{last.hints[0] ? `${last.hints[0].title}${last.hints.length > 1 ? ` und ${more(last.hints.length - 1)}` : ""}.` : "Alles im Rahmen."} <span className="font-semibold text-plate-ink">Ansehen ›</span></p>
          </button>
          <button type="button" aria-label="Rückblick schließen" onClick={() => saveSettings({ coachRecapSeen: monday }).catch(() => toast("Konnte nicht gespeichert werden."))}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-soft hover:bg-surface-2">✕</button>
        </div>
      </Card>
    );
  }

  return (
    <section className="mt-6">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-base font-semibold">Coach</h2>
        <button type="button" className="text-sm font-semibold text-plate-ink" onClick={() => navigate("coach")}>Wochenbilanz</button>
      </div>
      <p className="mb-2 text-sm text-soft">{summaryLine(view.input, view.targets)}</p>
      {view.hints.length ? (
        <>
          <HintList hints={view.hints} mode="week" monday={monday} limit={1} />
          {view.hints.length > 1 && (
            <button type="button" onClick={() => navigate("coach")} className="mt-1 min-h-10 text-sm font-semibold text-plate-ink">
              {more(view.hints.length - 1)} ›
            </button>
          )}
        </>
      ) : (
        <button type="button" onClick={() => navigate("coach")} className="w-full text-left">
          <Card className="p-3 text-sm"><span className="font-semibold text-ok">Alles im Rahmen.</span> <span className="text-soft">Details in der Wochenbilanz ›</span></Card>
        </button>
      )}
    </section>
  );
}

/** Pläne: Plan-Check der Musterwoche. */
export function PlanCheckCard() {
  const today = useToday();
  const view = useCoach("plan", mondayOf(today), today);
  if (!view || !view.settings.coachEnabled || !view.settings.weekTemplate.some((d) => d.length > 0)) return null;
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-base font-semibold">Coach zur Musterwoche</h2>
        <button type="button" className="text-sm font-semibold text-plate-ink" onClick={() => navigate("coach?plan=1")}>Details</button>
      </div>
      <p className="mb-2 text-sm text-soft">{summaryLine(view.input, view.targets)}</p>
      {view.hints.length
        ? <HintList hints={view.hints} mode="plan" monday={mondayOf(today)} />
        : <Card className="p-3 text-sm"><span className="font-semibold text-ok">Ausgewogen.</span> <span className="text-soft">Nichts fällt aus dem Rahmen.</span></Card>}
    </section>
  );
}

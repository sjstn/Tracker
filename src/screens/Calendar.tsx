import { useLiveQuery } from "dexie-react-hooks";
import { useLayoutEffect, useRef } from "react";
import { coachSnapshot } from "../db/coach";
import { Card, Empty, Section } from "../components/ui";
import { activeDaysBetween, calendarWeeks, dayKinds, planRate, streaks, type DayKind } from "../lib/calendar";
import { coachTargets } from "../lib/coach";
import { addDays } from "../lib/days";
import { niceDate, parseDay } from "../lib/format";
import { navigate } from "../lib/router";
import { useToday } from "../lib/useToday";
import { MONTHS } from "../lib/weeks";
import { HistoryList } from "./History";
import { ProgressPage } from "./Progress";

const WEEKS = 52;
const ROWS = ["Mo", "", "Mi", "", "Fr", "", "So"];
// Vollständige Klassennamen, damit Tailwind sie findet
const CELL: Record<DayKind | "none", string> = {
  gym: "bg-plate",
  run: "bg-track",
  both: "bg-[linear-gradient(135deg,var(--plate)_50%,var(--track)_50%)]",
  none: "bg-surface-2",
};
const KIND_TEXT: Record<DayKind, string> = { gym: "Kraft", run: "Ausdauer", both: "Kraft und Ausdauer" };

/** Ein Jahr als Kästchen, Serien und der gewählte Tag. */
export function Calendar({ day }: { day?: string }) {
  const today = useToday();
  const data = useLiveQuery(async () => {
    const { settings, snap } = await coachSnapshot();
    return { kinds: dayKinds(snap.sessions, snap.runs), streak: streaks(snap, coachTargets(settings), today), planDays: snap.planDays };
  }, [today]);
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [!!data]);
  if (!data) return null;

  const weeks = calendarWeeks(today, WEEKS);
  const selected = day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today ? day : null;
  const monthStart = today.slice(0, 8) + "01";
  const rate = planRate(data.planDays, monthStart, today);
  const { active, onTarget } = data.streak;
  const pick = (d: string) => navigate(d === selected ? "calendar" : `calendar?day=${d}`, true);

  return (
    <ProgressPage tab="calendar">
      <div className="grid grid-cols-2 gap-2">
        <StreakCard value={active.current} best={active.best} label="aktive Wochen in Folge" />
        <StreakCard value={onTarget.current} best={onTarget.best} label="Wochen im Ziel in Folge" />
      </div>
      <p className="mt-2 text-xs text-soft">Im Ziel: Ausdauer-Minuten und Krafteinheiten nach den Richtwerten des Coaches erreicht.</p>

      <Section title="Letztes Jahr">
        <Card className="p-3">
          <div ref={scroller} className="no-scrollbar flex gap-1 overflow-x-auto" style={{ touchAction: "pan-x pan-y" }}>
            <div className="sticky left-0 z-10 grid shrink-0 grid-rows-[1rem_repeat(7,1.25rem)] gap-1 bg-surface pr-1 text-[10px] leading-5 text-soft"
              style={{ boxShadow: "0.25rem 0 0 var(--surface)" }}>
              <span />
              {ROWS.map((r, i) => <span key={i}>{r}</span>)}
            </div>
            {weeks.map((monday, w) => {
              // Ganz links nur beschriften, wenn der Monat dort noch mindestens zwei Wochen läuft
              const first = w === 0 ? parseDay(monday).getDate() <= 14 : parseDay(monday).getMonth() !== parseDay(weeks[w - 1]).getMonth();
              return (
                <div key={monday} className="grid shrink-0 grid-rows-[1rem_repeat(7,1.25rem)] gap-1">
                  <span className="w-5 overflow-visible text-[10px] leading-4 whitespace-nowrap text-soft">{first ? MONTHS[parseDay(monday).getMonth()] : ""}</span>
                  {[...Array(7)].map((_, i) => {
                    const d = addDays(monday, i);
                    if (d > today) return <span key={d} />;
                    const kind = data.kinds.get(d);
                    return (
                      <button key={d} type="button" onClick={() => pick(d)}
                        aria-label={`${niceDate(d)}: ${kind ? KIND_TEXT[kind] : "kein Training"}`} aria-pressed={d === selected}
                        className={`h-5 w-5 rounded-[4px] ${CELL[kind ?? "none"]} ${d === selected ? "ring-2 ring-ink ring-offset-1 ring-offset-surface" : d === today ? "ring-1 ring-soft ring-offset-1 ring-offset-surface" : ""}`} />
                    );
                  })}
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
            {(["gym", "run", "both"] as const).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5"><span aria-hidden className={`h-3 w-3 rounded-[3px] ${CELL[k]}`} />{KIND_TEXT[k]}</span>
            ))}
          </div>
        </Card>
      </Section>

      {selected ? (
        <Section title={niceDate(selected)}>
          <HistoryList day={selected} empty={<Empty>An diesem Tag ist nichts eingetragen.</Empty>} />
        </Section>
      ) : (
        <p className="mt-3 text-sm text-soft">Tipp auf einen Tag, um zu sehen, was du gemacht hast.</p>
      )}

      <Section title={`${parseDay(today).toLocaleDateString("de-DE", { month: "long" })} bisher`}>
        <div className="grid grid-cols-2 gap-2">
          <Card className="p-3">
            <span className="block text-xs font-medium text-soft">Trainingstage</span>
            <b className="mt-0.5 block text-lg font-semibold tracking-tight tnum">{activeDaysBetween(data.kinds, monthStart, today)}</b>
          </Card>
          {rate.total > 0 && (
            <Card className="p-3">
              <span className="block text-xs font-medium text-soft">Plan erledigt</span>
              <b className="mt-0.5 block text-lg font-semibold tracking-tight tnum">{rate.done} von {rate.total}</b>
            </Card>
          )}
        </div>
      </Section>
    </ProgressPage>
  );
}

function StreakCard({ value, best, label }: { value: number; best: number; label: string }) {
  return (
    <Card className="p-3">
      <b className="block text-2xl font-semibold tracking-tight tnum">{value}</b>
      <span className="block text-xs font-medium text-soft">{label}</span>
      <span className="mt-1 block text-xs text-soft">Rekord: {best}</span>
    </Card>
  );
}

import { useLiveQuery } from "dexie-react-hooks";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { db } from "../db/db";
import type { PlanDay, Run, WorkoutSession } from "../db/types";
import { addDays } from "../lib/days";
import { fmt, localDay, parseDay } from "../lib/format";
import { navigate } from "../lib/router";
import { mondayOf, weekLabel, weekRange } from "../lib/weeks";
import { fmtTotalTime } from "../lib/sports";
import { Marker } from "./plan/Marker";
import { Card } from "./ui";

const DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

interface WeekData { sessions: WorkoutSession[]; runs: Run[]; planDays: PlanDay[]; volumeByDay: Map<string, number> }

/** Scroll-Position der Seite `i`; offsetLeft relativ zur ersten Seite, weil der Streifen selbst nicht positioniert ist. */
const pageLeft = (el: HTMLElement, i: number) => (el.children[i] as HTMLElement).offsetLeft - (el.children[0] as HTMLElement).offsetLeft;

/** Wochenstreifen der Startseite: seitlich wischen, zurück bis zum ersten Eintrag, vor bis zur nächsten Woche. */
export function WeekStrip({ today, planActive }: { today: string; planActive: boolean }) {
  const data = useLiveQuery(async (): Promise<WeekData> => {
    const [sessions, runs, planDays, sets] = await Promise.all([
      db.sessions.toArray(), db.runs.toArray(), db.planDays.toArray(), db.loggedSets.toArray(),
    ]);
    const volumeByDay = new Map<string, number>();
    for (const s of sets) {
      if (s.isWarmup) continue;
      const day = localDay(s.performedAt);
      volumeByDay.set(day, (volumeByDay.get(day) ?? 0) + s.weight * s.reps);
    }
    return { sessions, runs, planDays, volumeByDay };
  }, []);

  const earliest = data
    ? [...data.sessions.map((s) => localDay(s.performedAt)), ...data.runs.map((r) => r.date), ...data.planDays.map((d) => d.date)].sort()[0] ?? null
    : null;
  const weeks = weekRange(earliest, today);
  const current = weeks.indexOf(mondayOf(today));

  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(current);
  const placed = useRef(false);

  // Beim Öffnen ohne Animation auf "Diese Woche". Neue Woche (App lief über Sonntag weiter): Home setzt den Streifen
  // per key neu auf, dadurch steht er wieder auf der aktuellen Woche.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !data || placed.current) return;
    el.scrollLeft = current * el.clientWidth;
    setPage(current);
    placed.current = true;
  }, [data, current]);

  // Sicherheitsnetz fürs Einrasten: Safari bleibt beim Wischen gelegentlich zwischen zwei Wochen stehen.
  // Ruht der Streifen kurz und liegt kein Finger mehr auf, wird auf die nächstgelegene Woche gezogen.
  const touching = useRef(false);
  const settle = useRef<number | undefined>(undefined);
  const nearest = (el: HTMLDivElement) => Math.round(el.scrollLeft / el.clientWidth);
  const snapNow = () => {
    const el = scroller.current;
    if (!el || touching.current || !el.clientWidth) return;
    const to = Math.min(Math.max(nearest(el), 0), el.children.length - 1);
    const left = pageLeft(el, to);
    if (Math.abs(el.scrollLeft - left) > 1) el.scrollTo({ left, behavior: "smooth" });
    setPage(to);
  };
  const scheduleSnap = () => { window.clearTimeout(settle.current); settle.current = window.setTimeout(snapNow, 120); };
  useEffect(() => () => window.clearTimeout(settle.current), []);

  const onScroll = () => {
    const el = scroller.current;
    if (el && el.clientWidth) setPage(nearest(el));
    scheduleSnap();
  };
  const go = (to: number) => {
    const el = scroller.current;
    if (el && el.children[to]) el.scrollTo({ left: pageLeft(el, to), behavior: "smooth" });
  };

  const shown = weeks[Math.min(Math.max(page, 0), weeks.length - 1)];
  const isNext = shown === addDays(mondayOf(today), 7);

  return (
    <>
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-2xl font-semibold tracking-tight" aria-live="polite">{weekLabel(shown, today)}</h1>
        <button type="button" aria-label="Vorherige Woche" disabled={page <= 0} onClick={() => go(page - 1)}
          className="h-10 w-10 rounded-lg text-2xl text-soft hover:bg-surface-2 disabled:opacity-25">‹</button>
        <button type="button" aria-label="Nächste Woche" disabled={page >= weeks.length - 1} onClick={() => go(page + 1)}
          className="h-10 w-10 rounded-lg text-2xl text-soft hover:bg-surface-2 disabled:opacity-25">›</button>
      </div>

      <div ref={scroller} onScroll={onScroll}
        onTouchStart={() => { touching.current = true; window.clearTimeout(settle.current); }}
        onTouchEnd={() => { touching.current = false; scheduleSnap(); }}
        onTouchCancel={() => { touching.current = false; scheduleSnap(); }}
        className="no-scrollbar -mx-4 mt-3 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        style={{ touchAction: "pan-x pan-y" }}>
        {weeks.map((monday) => (
          <div key={monday} className="w-full shrink-0 snap-start snap-always px-4" role="group" aria-label={weekLabel(monday, today)}>
            {data && <WeekPage monday={monday} today={today} data={data} />}
          </div>
        ))}
      </div>

      {/* Platz immer freihalten: Ein Link, der beim Wischen auftaucht, verschiebt die Seite und stört das Einrasten */}
      {planActive && (
        <button type="button" onClick={() => navigate("week?focus=next")} tabIndex={isNext ? 0 : -1} aria-hidden={!isNext}
          className={`mt-2 min-h-6 text-sm font-semibold text-plate-ink ${isNext ? "" : "invisible"}`}>Nächste Woche ändern</button>
      )}
    </>
  );
}

// memo: Beim Wischen ändert sich nur die Überschrift, die Wochen selbst müssen nicht neu gezeichnet werden
const WeekPage = memo(function WeekPage({ monday, today, data }: { monday: string; today: string; data: WeekData }) {
  const days = [...Array(7)].map((_, i) => addDays(monday, i));
  const sunday = days[6];
  const inWeek = (d: string) => d >= monday && d <= sunday;
  const sessions = data.sessions.filter((s) => inWeek(localDay(s.performedAt)));
  const runs = data.runs.filter((r) => inWeek(r.date));
  const volume = days.reduce((t, d) => t + (data.volumeByDay.get(d) ?? 0), 0);
  const enduranceSec = runs.reduce((t, r) => t + r.seconds, 0);

  return (
    <>
      <Card className="p-2">
        <div className="grid grid-cols-7 gap-1">
          {days.map((iso, i) => {
            const plan = data.planDays.find((p) => p.date === iso);
            const gym = sessions.filter((s) => localDay(s.performedAt) === iso && !s.planItemId).length;
            const run = runs.filter((r) => r.date === iso && !r.planItemId).length;
            const isToday = iso === today;
            return (
              <div key={iso} aria-label={`${DAYS[i]} ${parseDay(iso).getDate()}.: ${plan?.items.map((x) => `${x.label} ${x.status === "done" ? "erledigt" : x.status === "skipped" ? "ausgelassen" : "geplant"}`).join(", ") || "frei"}${gym + run ? `, ${gym + run} ohne Plan` : ""}`}
                className={`flex min-h-20 flex-col items-center gap-0.5 rounded-lg py-2 ${isToday ? "bg-tint ring-1 ring-plate/30" : ""}`}>
                <span className={`text-xs font-medium ${isToday ? "text-plate-ink" : "text-soft"}`}>{DAYS[i]}</span>
                <span className={`text-base font-semibold ${isToday ? "text-plate-ink" : ""}`}>{parseDay(iso).getDate()}</span>
                <span className="mt-1 flex flex-col items-center gap-1">
                  {plan?.items.map((x) => <Marker key={x.id} kind={x.ref.kind} status={x.status} />)}
                  {[...Array(gym)].map((_, k) => <Marker key={"g" + k} kind="routine" />)}
                  {[...Array(run)].map((_, k) => <Marker key={"r" + k} kind="runPlan" />)}
                </span>
              </div>
            );
          })}
        </div>
      </Card>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat value={String(sessions.length + runs.length)} label="Einheiten" />
        <Stat value={`${fmt(volume / 1000, 1)} t`} label="bewegt" />
        <Stat value={fmtTotalTime(enduranceSec)} label="Ausdauer" />
      </div>
    </>
  );
});

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Card className="p-3">
      <span className="block text-xs font-medium text-soft">{label}</span>
      <b className="mt-0.5 block text-lg font-semibold tracking-tight tnum">{value}</b>
    </Card>
  );
}

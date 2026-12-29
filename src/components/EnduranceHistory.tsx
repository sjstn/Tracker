import { useState } from "react";
import type { HrZone, Run, RunPlan, Sport } from "../db/types";
import { addDays } from "../lib/days";
import { historyRuns, sportHistory, zoneProgress } from "../lib/endurance";
import { fmt, niceDate } from "../lib/format";
import { zoneRange, type ZoneBounds } from "../lib/hrZones";
import { isBike, swimStyleLabel, tempo } from "../lib/sports";
import { efficiency, EFFICIENCY_SPAN, inRange, plausibleRuns, TREND_RANGES, trendValues, type TrendRange } from "../lib/trend";
import { useToday } from "../lib/useToday";
import { TrendChart } from "./TrendChart";
import { Card, Section } from "./ui";

// Rad in km/h, Schwimmen Sekunden pro 100 m, Laufen Sekunden pro km
const fromPace = (sport: Sport, secPerKm: number) => (isBike(sport) ? 3600 / secPerKm : sport === "swim" ? secPerKm / 10 : secPerKm);
const formatTempo = (sport: Sport, v: number) => {
  if (isBike(sport)) return `${fmt(v, 1)} km/h`;
  const t = tempo(sport, sport === "swim" ? 0.1 : 1, v);
  return t ? `${t.value} ${t.unit}` : "";
};

/** Bei Intervallen und Schwimmstilen dazusagen, weil nur diese Form in der Kurve steckt. */
const formLabel = (r: Run) => [r.sport === "swim" && r.swimStyle ? swimStyleLabel(r.swimStyle) : "", r.intervals ? "Intervalle" : ""].filter(Boolean).join(", ");
const chartTitle = (r: Run) => (formLabel(r) ? `Verlauf (${formLabel(r)})` : "Verlauf");

/** Gewählter Zeitraum: der kürzeste mit mindestens zwei Einheiten, solange nichts anderes gewählt ist. */
function defaultRange(list: Run[], today: string): TrendRange {
  return TREND_RANGES.map(([k]) => k).find((k) => inRange(list, k, today).length >= 2) ?? "all";
}

const Toggle = <K extends string>({ value, options, onChange, label }: { value: K; options: [K, string][]; onChange: (k: K) => void; label: string }) => (
  <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-0.5 rounded-lg bg-surface-2 p-0.5 text-xs font-medium">
    {options.map(([k, l]) => (
      <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}
        className={`min-h-9 rounded-md px-2 ${value === k ? "bg-surface text-ink shadow-sm" : "text-soft"}`}>{l}</button>
    ))}
  </div>
);

/** Tempo und Puls untereinander mit gemeinsamer Zeitachse: blasse Einheiten, kräftige Trendlinie (4 Wochen). */
function TempoTrend({ sport, runs, zone }: { sport: Sport; runs: Run[]; zone?: { zone: HrZone; min: number; max: number } | null }) {
  const today = useToday();
  const { kept, dropped } = plausibleRuns(sport, runs);
  const [range, setRange] = useState<TrendRange | null>(null);
  const [active, setActive] = useState<{ i: number; key: string } | null>(null);
  const r = range ?? defaultRange(kept, today);
  const list = inRange(kept, r, today);
  const hidden = inRange(dropped, r, today).length;
  const rangeToggle = <Toggle label="Zeitraum" value={r} options={TREND_RANGES} onChange={(k) => { setRange(k); setActive(null); }} />;
  const hiddenNote = hidden > 0 && (
    <p className="text-xs text-soft">{hidden === 1 ? "1 Einheit" : `${hidden} Einheiten`} mit unplausiblem Tempo ausgeblendet, z. B. Laufband ohne richtige Distanz.</p>
  );
  if (list.length < 2) {
    return <div className="grid gap-3">{rangeToggle}<p className="text-sm text-soft">In diesem Zeitraum gibt es zu wenige Einheiten für einen Verlauf.</p>{hiddenNote}</div>;
  }
  const dates = list.map((x) => x.date);
  const from = r === "all" ? dates[0] : addDays(today, r === "3m" ? -90 : -364);
  const tempoValues = list.map((x) => fromPace(sport, x.seconds / x.km));
  const hrValues = list.map((x) => x.avgHr);
  const tempoTrend = trendValues(list.map((x, i) => ({ date: x.date, value: tempoValues[i] })));
  const hrTrend = trendValues(list.map((x) => ({ date: x.date, value: x.avgHr })));
  const hasHr = hrValues.some((v) => v !== null);
  // Nur beim Laufen: Tempo bei gleichem Puls
  const eff = sport === "run" ? efficiency(list) : null;
  const effTrend = eff ? trendValues(list.map((x, i) => ({ date: x.date, value: eff.values[i] }))) : null;
  const key = `${r}|${list.length}|${dates[dates.length - 1]}`;
  const a = active?.key === key ? active.i : null;
  const pick = (i: number) => setActive({ i, key });
  const tempoText = (v: number) => formatTempo(sport, v);
  const hrText = (v: number) => `${Math.round(v)}`;
  const firstLast = (xs: (number | null)[]) => {
    const k = xs.filter((v): v is number => v !== null);
    return k.length >= 2 ? [k[0], k[k.length - 1]] as const : null;
  };
  const tt = firstLast(tempoTrend), ht = firstLast(hrTrend), et = effTrend ? firstLast(effTrend) : null;
  const summary = (
    <>
      Trend: <b className="font-semibold text-ink">{tt ? `${tempoText(tt[0])} → ${tempoText(tt[1])}` : tempoText(tempoValues[tempoValues.length - 1])}</b>
      {ht && <>, Ø-Puls <b className="font-semibold text-ink">{hrText(ht[0])} → {hrText(ht[1])}</b></>}
      {eff && et && <>, bei Puls {eff.ref} <b className="font-semibold text-ink">{tempoText(et[0])} → {tempoText(et[1])}</b></>}
    </>
  );
  const shown = a !== null ? list[a] : null;

  return (
    <div className="grid gap-3">
      {rangeToggle}
      <div>
        <p className="mb-1 flex items-center gap-1.5 text-sm font-medium">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-[var(--tempo)]" />Tempo <span className="font-normal text-soft">(oben = schneller)</span>
        </p>
        <TrendChart dates={dates} from={from} to={today} values={tempoValues} trend={tempoTrend} format={tempoText} color="var(--tempo)" invert={!isBike(sport)}
          axis={!hasHr} active={a} onPick={pick} label={`Tempo, Trend ${tt ? `${tempoText(tt[0])} bis ${tempoText(tt[1])}` : ""}`} />
      </div>
      {hasHr && (
        <div>
          <p className="mb-1 flex flex-wrap items-center gap-1.5 text-sm font-medium">
            <span aria-hidden className="h-0.5 w-4 rounded-full bg-[var(--pulse)]" />Ø-Puls
            {zone && <span className="font-normal text-soft">(Band: Zone {zone.zone}, {zone.min}–{zone.max})</span>}
          </p>
          <TrendChart dates={dates} from={from} to={today} values={hrValues} trend={hrTrend} format={(v) => `${Math.round(v)} Schläge`} color="var(--pulse)"
            band={zone ?? undefined} axis={!eff} active={a} onPick={pick} height={100} label={`Durchschnittspuls${ht ? `, Trend ${hrText(ht[0])} bis ${hrText(ht[1])}` : ""}`} />
        </div>
      )}
      {eff && effTrend && (
        <div>
          <p className="mb-1 flex flex-wrap items-center gap-1.5 text-sm font-medium">
            <span aria-hidden className="h-0.5 w-4 rounded-full bg-[var(--tempo)] opacity-60" />Tempo bei Puls {eff.ref} <span className="font-normal text-soft">(oben = fitter)</span>
          </p>
          <TrendChart dates={dates} from={from} to={today} values={eff.values} trend={effTrend} format={tempoText} color="var(--tempo)" invert
            axis active={a} onPick={pick} height={100} label={`Tempo bei Puls ${eff.ref}${et ? `, Trend ${tempoText(et[0])} bis ${tempoText(et[1])}` : ""}`} />
          <p className="mt-1 text-xs text-soft">Jeder Lauf auf Puls {eff.ref} umgerechnet, nur mit Ø-Puls {eff.ref - EFFICIENCY_SPAN}–{eff.ref + EFFICIENCY_SPAN}. Wirst du bei gleichem Puls schneller, wächst deine Ausdauer.</p>
        </div>
      )}
      <p aria-live="polite" className="min-h-4 text-xs text-soft tnum">
        {shown ? <>{niceDate(shown.date)}: <b className="font-semibold text-ink">{tempoText(fromPace(sport, shown.seconds / shown.km))}</b>{shown.avgHr !== null && <>, Ø-Puls <b className="font-semibold text-ink">{shown.avgHr}</b></>}{eff?.values[a!] != null && <>, bei Puls {eff.ref} <b className="font-semibold text-ink">{tempoText(eff.values[a!]!)}</b></>}</> : summary}
      </p>
      {hiddenNote}
    </div>
  );
}

/** Verlauf einer Ausdauer-Art. `runs`: alle Einheiten dieser Sportart; Standard ist nur diese Art. */
export function EnduranceHistory({ plan, runs, zones }: { plan: RunPlan; runs: Run[]; zones: ZoneBounds | null }) {
  const [scope, setScope] = useState<"plan" | "all">("plan");
  const own = runs.filter((r) => r.runPlanId === plan.id);
  const others = runs.some((r) => r.sport === plan.sport && r.runPlanId !== plan.id);
  const list = historyRuns(plan, scope === "plan" ? own : runs, Infinity);
  if (!own.length) return null;
  if (!list.length) {
    return <Section title="Verlauf"><p className="text-sm text-soft">Noch keine Einheiten mit {plan.sport === "swim" && plan.swimStyle ? "diesem Stil" : "dieser Sportart"}.</p></Section>;
  }
  const zone = plan.hrZone && zones ? zoneRange(zones, plan.hrZone as HrZone) : null;
  const progress = plan.hrZone ? zoneProgress(list) : null;
  const pace = (v: number) => formatTempo(plan.sport, fromPace(plan.sport, v));
  const allLabel = plan.sport === "run" ? "Alle Läufe" : plan.sport === "swim" ? "Alles Schwimmen" : "Alles Rad";
  return (
    <Section title={chartTitle(list[0])}>
      <Card className="grid gap-3 p-3">
        {others && <Toggle label="Einheiten" value={scope} options={[["plan", `Nur ${plan.name}`], ["all", allLabel]]} onChange={setScope} />}
        <TempoTrend key={scope} sport={plan.sport} runs={list} zone={scope === "plan" ? zone : null} />
        {progress && scope === "plan" && (
          <p className="text-sm">
            Tempo in Zone {plan.hrZone}: vor 4 Wochen <b className="tnum">{pace(progress.before)}</b>, jetzt <b className="tnum">{pace(progress.now)}</b>
          </p>
        )}
      </Card>
    </Section>
  );
}

/** Verlauf einer ganzen Sportart, auch für Einheiten ohne Art. Weitere Formen sind eingeklappt, damit die Liste nah bleibt. */
export function SportHistory({ sport, runs }: { sport: Sport; runs: Run[] }) {
  const [first, ...rest] = sportHistory(sport, runs);
  if (!first) return null;
  const chart = (list: Run[]) => (
    <Section key={chartTitle(list[0])} title={chartTitle(list[0])}><Card className="p-3"><TempoTrend sport={sport} runs={list} /></Card></Section>
  );
  return (
    <>
      {chart(first)}
      {rest.length > 0 && (
        <details className="mt-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-plate-ink">{rest.length === 1 ? "Weitere Kurve" : `${rest.length} weitere Kurven`}: {rest.map((l) => formLabel(l[0]) || "ohne Intervalle").join(" · ")}</summary>
          {rest.map(chart)}
        </details>
      )}
    </>
  );
}

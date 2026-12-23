import type { HrZone, Run, RunPlan, Sport } from "../db/types";
import { historyRuns, sportHistory, zoneProgress } from "../lib/endurance";
import { fmt } from "../lib/format";
import { zoneRange, type ZoneBounds } from "../lib/hrZones";
import { isBike, swimStyleLabel, tempo } from "../lib/sports";
import { LineChart } from "./LineChart";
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

/** Tempo und Puls in einem Diagramm: schneller bei gleichem Puls = fitter. */
function TempoChart({ sport, list, zone }: { sport: Sport; list: Run[]; zone?: { zone: HrZone; min: number; max: number } | null }) {
  const hasHr = list.some((r) => r.avgHr !== null);
  return (
    <div>
      <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded-full bg-[var(--tempo)]" />Tempo <span className="font-normal text-soft">(oben = schneller)</span></span>
        {hasHr && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded-full bg-[var(--pulse)]" />Ø-Puls{zone && <span className="font-normal text-soft">(hinterlegt: Zone {zone.zone}, {zone.min}–{zone.max})</span>}</span>}
      </p>
      <LineChart unit="" format={(v) => formatTempo(sport, v)} invert={!isBike(sport)} color="var(--tempo)" height={hasHr ? 200 : 150}
        points={list.map((r) => ({ date: r.date, value: fromPace(sport, r.seconds / r.km), note: r.avgHr !== null ? `Ø-Puls ${r.avgHr}` : undefined }))}
        second={{ values: list.map((r) => r.avgHr), color: "var(--pulse)", format: (v) => `${Math.round(v)} Schläge`, band: zone ?? undefined }} />
    </div>
  );
}

/** Verlauf einer Ausdauer-Art. */
export function EnduranceHistory({ plan, runs, zones }: { plan: RunPlan; runs: Run[]; zones: ZoneBounds | null }) {
  const list = historyRuns(plan, runs);
  if (!runs.length) return null;
  if (!list.length) {
    return <Section title="Verlauf"><p className="text-sm text-soft">Noch keine Einheiten mit {plan.sport === "swim" && plan.swimStyle ? "diesem Stil" : "dieser Sportart"}.</p></Section>;
  }
  const zone = plan.hrZone && zones ? zoneRange(zones, plan.hrZone as HrZone) : null;
  const progress = plan.hrZone ? zoneProgress(list) : null;
  const pace = (v: number) => formatTempo(plan.sport, fromPace(plan.sport, v));
  return (
    <Section title={chartTitle(list[0])}>
      <Card className="grid gap-4 p-3">
        <TempoChart sport={plan.sport} list={list} zone={zone} />
        {progress && (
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
    <Section key={chartTitle(list[0])} title={chartTitle(list[0])}><Card className="p-3"><TempoChart sport={sport} list={list} /></Card></Section>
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

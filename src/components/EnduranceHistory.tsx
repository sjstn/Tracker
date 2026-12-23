import type { HrZone, Run, RunPlan } from "../db/types";
import { historyRuns, zoneProgress } from "../lib/endurance";
import { fmt } from "../lib/format";
import { zoneRange } from "../lib/hrZones";
import { isBike, swimStyleLabel, tempo } from "../lib/sports";
import { LineChart } from "./LineChart";
import { Card, Section } from "./ui";

/** Tempo und Puls einer Ausdauer-Art in einem Diagramm: schneller bei gleichem Puls = fitter. */
export function EnduranceHistory({ plan, runs, maxHr }: { plan: RunPlan; runs: Run[]; maxHr: number | null }) {
  const list = historyRuns(plan, runs);
  if (!runs.length) return null;
  if (!list.length) {
    return <Section title="Verlauf"><p className="text-sm text-soft">Noch keine Einheiten mit {plan.sport === "swim" && plan.swimStyle ? "diesem Stil" : "dieser Sportart"}.</p></Section>;
  }
  const swim = plan.sport === "swim";
  const bike = isBike(plan.sport);
  // Rad in km/h, Schwimmen Sekunden pro 100 m, Laufen Sekunden pro km
  const format = (v: number) => {
    if (bike) return `${fmt(v, 1)} km/h`;
    const t = tempo(plan.sport, swim ? 0.1 : 1, v);
    return t ? `${t.value} ${t.unit}` : "";
  };
  const fromPace = (secPerKm: number) => (bike ? 3600 / secPerKm : swim ? secPerKm / 10 : secPerKm);
  const value = (r: Run) => fromPace(r.seconds / r.km);
  const hasHr = list.some((r) => r.avgHr !== null);
  const zone = plan.hrZone && maxHr ? zoneRange(maxHr, plan.hrZone as HrZone) : null;
  const progress = plan.hrZone ? zoneProgress(list) : null;
  const kinds = [swim && list[0].swimStyle ? swimStyleLabel(list[0].swimStyle) : "", list[0].intervals ? "Intervalle" : ""].filter(Boolean).join(", ");

  return (
    <Section title={kinds ? `Verlauf (${kinds})` : "Verlauf"}>
      <Card className="grid gap-4 p-3">
        <div>
          <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
            <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded-full bg-[var(--tempo)]" />Tempo <span className="font-normal text-soft">(oben = schneller)</span></span>
            {hasHr && <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded-full bg-[var(--pulse)]" />Ø-Puls{zone && <span className="font-normal text-soft">(hinterlegt: Zone {zone.zone}, {zone.min}–{zone.max})</span>}</span>}
          </p>
          <LineChart unit="" format={format} invert={!bike} color="var(--tempo)" height={hasHr ? 200 : 150}
            points={list.map((r) => ({ date: r.date, value: value(r), note: r.avgHr !== null ? `Ø-Puls ${r.avgHr}` : undefined }))}
            second={{ values: list.map((r) => r.avgHr), color: "var(--pulse)", format: (v) => `${Math.round(v)} Schläge`, band: zone ?? undefined }} />
        </div>
        {progress && (
          <p className="text-sm">
            Tempo in Zone {plan.hrZone}: vor 4 Wochen <b className="tnum">{format(fromPace(progress.before))}</b>, jetzt <b className="tnum">{format(fromPace(progress.now))}</b>
          </p>
        )}
      </Card>
    </Section>
  );
}

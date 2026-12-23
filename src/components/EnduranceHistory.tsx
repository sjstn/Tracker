import type { HrZone, Run, RunPlan } from "../db/types";
import { historyRuns, zoneProgress } from "../lib/endurance";
import { fmt } from "../lib/format";
import { zoneRange } from "../lib/hrZones";
import { isBike, swimStyleLabel, tempo } from "../lib/sports";
import { LineChart } from "./LineChart";
import { Card, Section } from "./ui";

/** Tempo und Puls einer Ausdauer-Art untereinander mit gleicher Zeitachse: schneller bei gleichem Puls = fitter. */
export function EnduranceHistory({ plan, runs, maxHr }: { plan: RunPlan; runs: Run[]; maxHr: number | null }) {
  const list = historyRuns(plan, runs);
  if (!list.length) return null;
  const bike = isBike(plan.sport);
  // Rad in km/h, sonst Sekunden pro km (oben = schneller)
  const format = (v: number) => {
    if (bike) return `${fmt(v, 1)} km/h`;
    const t = tempo(plan.sport, 1, v);
    return t ? `${t.value} ${t.unit}` : "";
  };
  const value = (r: Run) => (bike ? r.km / (r.seconds / 3600) : r.seconds / r.km);
  const withHr = list.filter((r) => r.avgHr !== null);
  const range: [string, string] = [list[0].date, list[list.length - 1].date];
  const zone = plan.hrZone && maxHr ? zoneRange(maxHr, plan.hrZone as HrZone) : null;
  const progress = plan.hrZone ? zoneProgress(list) : null;
  const style = plan.sport === "swim" && list[0].swimStyle ? ` (${swimStyleLabel(list[0].swimStyle)})` : "";

  return (
    <Section title={`Verlauf${style}`}>
      <Card className="grid gap-4 p-3">
        <div>
          <p className="mb-1 text-sm font-medium">Tempo <span className="font-normal text-soft">(oben = schneller)</span></p>
          <LineChart unit="" format={format} invert={!bike} range={range}
            points={list.map((r) => ({ date: r.date, value: value(r), note: r.avgHr !== null ? `Ø-Puls ${r.avgHr}` : undefined }))} />
        </div>
        {withHr.length > 1 && (
          <div>
            <p className="mb-1 text-sm font-medium">Ø-Puls{zone && <span className="font-normal text-soft"> (hinterlegt: Zone {zone.zone}, {zone.min}–{zone.max})</span>}</p>
            <LineChart unit="Schläge" height={120} highlight={false} range={range} band={zone ?? undefined}
              points={withHr.map((r) => ({ date: r.date, value: r.avgHr!, note: format(value(r)) }))} />
          </div>
        )}
        {progress && (
          <p className="text-sm">
            Tempo in Zone {plan.hrZone}: vor 4 Wochen <b className="tnum">{format(bike ? 3600 / progress.before : progress.before)}</b>, jetzt <b className="tnum">{format(bike ? 3600 / progress.now : progress.now)}</b>
          </p>
        )}
      </Card>
    </Section>
  );
}

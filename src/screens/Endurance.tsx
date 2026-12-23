import { useLiveQuery } from "dexie-react-hooks";
import { EnduranceHistory } from "../components/EnduranceHistory";
import { Marker } from "../components/plan/Marker";
import { useMaxHr } from "../components/useMaxHr";
import { Button, Card, Empty, Header, Section } from "../components/ui";
import { db } from "../db/db";
import type { Run } from "../db/types";
import { niceDate } from "../lib/format";
import { back, navigate } from "../lib/router";
import { describeTarget } from "../lib/runTarget";
import { sportLabel, tempo } from "../lib/sports";
import { HistoryList } from "./History";
import { ProgressPage } from "./Progress";

/** Alle Ausdauer-Arten mit ihrer letzten Einheit; dahinter liegen die Kurven. */
export function EnduranceOverview() {
  const plans = useLiveQuery(() => db.runPlans.orderBy("order").toArray(), []);
  const runs = useLiveQuery(() => db.runs.toArray(), []);
  if (!plans || !runs) return null;
  const line = (list: Run[]) => {
    if (!list.length) return "Noch keine Einheit";
    const last = list.reduce((a, r) => (r.date > a.date ? r : a));
    const t = tempo(last.sport, last.km, last.seconds);
    return `${list.length} ${list.length === 1 ? "Einheit" : "Einheiten"} · zuletzt ${niceDate(last.date)}${t ? ` · ${t.value} ${t.unit}` : ""}`;
  };
  return (
    <ProgressPage tab="endurance">
      {!plans.length ? (
        <Empty>Kurven gibt es je Ausdauer-Art, z. B. „Zone 2“. Leg eine unter „Pläne“ → „Trainings“ an und wähl sie beim Eintragen aus.</Empty>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {plans.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => navigate(`endurance/${p.id}`)} className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left">
                  <Marker kind="runPlan" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{p.name} <span className="font-normal text-soft">· {sportLabel(p.sport)}</span></span>
                    <span className="block text-xs text-soft tnum">{line(runs.filter((r) => r.runPlanId === p.id))}</span>
                  </span>
                  <span aria-hidden className="text-soft">›</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </ProgressPage>
  );
}

export function EnduranceDetail({ id }: { id: number }) {
  const plan = useLiveQuery(async () => (await db.runPlans.get(id)) ?? null, [id]);
  const runs = useLiveQuery(() => db.runs.filter((r) => r.runPlanId === id).toArray(), [id]);
  const maxHr = useMaxHr();
  if (plan === undefined || !runs) return null;
  if (!plan) return <div><Header title="Ausdauer-Art" onBack={() => back("endurance")} /><Empty>Diese Ausdauer-Art gibt es nicht mehr.</Empty></div>;
  return (
    <div>
      <Header title={plan.name} onBack={() => back("endurance")} />
      <Card className="flex items-center gap-3 p-3">
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-soft">{sportLabel(plan.sport)} · Ziel</span>
          <span className="block text-sm font-semibold">{describeTarget(plan, maxHr)}</span>
        </span>
        <Button className="min-h-10" onClick={() => navigate(`runplan/${id}`)}>Ändern</Button>
      </Card>
      {runs.length ? (
        <>
          <EnduranceHistory plan={plan} runs={runs} maxHr={maxHr ?? null} />
          <Section title="Alle Einheiten"><HistoryList runPlanId={id} empty={null} /></Section>
        </>
      ) : <div className="mt-4"><Empty>Noch keine Einheit. Nach dem ersten Eintrag siehst du hier Tempo und Puls.</Empty></div>}
    </div>
  );
}

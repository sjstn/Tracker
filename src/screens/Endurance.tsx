import { useLiveQuery } from "dexie-react-hooks";
import { EnduranceHistory } from "../components/EnduranceHistory";
import { Marker } from "../components/plan/Marker";
import { useZones } from "../components/useZones";
import { Button, Card, Empty, Header, Section } from "../components/ui";
import { db } from "../db/db";
import type { Run } from "../db/types";
import { clock, fmtPace, niceDate } from "../lib/format";
import { personalBests } from "../lib/fitAnalysis";
import { back, navigate } from "../lib/router";
import { describeTarget } from "../lib/runTarget";
import { SPORTS, sportLabel, tempo } from "../lib/sports";
import { HistoryList } from "./History";
import { ProgressPage } from "./Progress";

/** Alle Ausdauer-Arten und Sportarten mit ihrer letzten Einheit; dahinter liegen die Kurven. */
export function EnduranceOverview() {
  const plans = useLiveQuery(() => db.runPlans.orderBy("order").toArray(), []);
  const runs = useLiveQuery(() => db.runs.toArray(), []);
  if (!plans || !runs) return null;
  const sports = SPORTS.filter((s) => runs.some((r) => r.sport === s.id));
  const line = (list: Run[]) => {
    if (!list.length) return "Noch keine Einheit";
    const last = list.reduce((a, r) => (r.date > a.date ? r : a));
    const t = tempo(last.sport, last.km, last.seconds);
    return `${list.length} ${list.length === 1 ? "Einheit" : "Einheiten"} · zuletzt ${niceDate(last.date)}${t ? ` · ${t.value} ${t.unit}` : ""}`;
  };
  return (
    <ProgressPage tab="endurance">
      <Button className="mb-3 w-full" onClick={() => navigate("import")}>Aus Garmin-Dateien importieren</Button>
      {!plans.length ? (
        <Empty>Leg unter „Pläne“ → „Trainings“ eine Ausdauer-Art an, z. B. „Zone 2“, und wähl sie beim Eintragen aus. Dann bekommt sie hier ihre eigene Kurve.</Empty>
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
      <PersonalBests runs={runs} />
      {sports.length > 0 && (
        <Section title="Nach Sportart">
          <Card>
            <ul className="divide-y divide-line">
              {sports.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => navigate(`history?filter=${s.id}`)} className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left">
                    <Marker kind="runPlan" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{s.label}</span>
                      <span className="block text-xs text-soft tnum">{line(runs.filter((r) => r.sport === s.id))}</span>
                    </span>
                    <span aria-hidden className="text-soft">›</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </Section>
      )}
    </ProgressPage>
  );
}

/** Schnellste Zeiten beim Laufen, aus den Garmin-Dateien (auch mitten in längeren Läufen). */
function PersonalBests({ runs }: { runs: Run[] }) {
  const bests = personalBests(runs);
  if (!bests.length) return null;
  return (
    <Section title="Bestzeiten Laufen">
      <Card>
        <ul className="divide-y divide-line">
          {bests.map((b) => (
            <li key={b.km}>
              <button type="button" onClick={() => b.runId && navigate(`run/${b.runId}`)} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{b.label}</span>
                  <span className="block text-xs text-soft">{niceDate(b.date)}</span>
                </span>
                <span className="text-right tnum">
                  <b className="block text-sm font-semibold">{clock(b.seconds)}</b>
                  <span className="block text-xs text-soft">{fmtPace(b.seconds / b.km)} /km</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-1.5 text-xs text-soft">Aus den Garmin-Dateien, auch Abschnitte längerer Läufe. Zeit-Ziele nutzen diese Werte.</p>
    </Section>
  );
}

export function EnduranceDetail({ id }: { id: number }) {
  const plan = useLiveQuery(async () => (await db.runPlans.get(id)) ?? null, [id]);
  // Alle Einheiten der Sportart: Der Verlauf kann zwischen „nur diese Art“ und allen umschalten
  const runs = useLiveQuery(async () => {
    const p = await db.runPlans.get(id);
    return p ? db.runs.filter((r) => r.sport === p.sport).toArray() : [];
  }, [id]);
  const zones = useZones();
  if (plan === undefined || !runs) return null;
  if (!plan) return <div><Header title="Ausdauer-Art" onBack={() => back("endurance")} /><Empty>Diese Ausdauer-Art gibt es nicht mehr.</Empty></div>;
  return (
    <div>
      <Header title={plan.name} onBack={() => back("endurance")} />
      <Card className="flex items-center gap-3 p-3">
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-soft">{sportLabel(plan.sport)} · Ziel</span>
          <span className="block text-sm font-semibold">{describeTarget(plan, zones)}</span>
        </span>
        <Button className="min-h-10" onClick={() => navigate(`runplan/${id}`)}>Ändern</Button>
      </Card>
      {runs.some((r) => r.runPlanId === id) ? (
        <>
          <EnduranceHistory plan={plan} runs={runs} zones={zones ?? null} />
          <Section title="Alle Einheiten"><HistoryList runPlanId={id} empty={null} /></Section>
        </>
      ) : <div className="mt-4"><Empty>Noch keine Einheit. Nach dem ersten Eintrag siehst du hier Tempo und Puls.</Empty></div>}
    </div>
  );
}

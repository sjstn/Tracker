import { arrayMove } from "@dnd-kit/sortable";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Marker } from "../components/plan/Marker";
import { useZones } from "../components/useZones";
import { Button, Card, Empty, Field, Header, Input, PageTabs, Section, Segments, Sheet, toast } from "../components/ui";
import { db, RUN_PLAN_FIELD_DEFAULTS } from "../db/db";
import { startWorkout } from "../db/repo";
import { openItemToday } from "../db/schedule";
import type { Sport } from "../db/types";
import { navigate } from "../lib/router";
import { describeTarget } from "../lib/runTarget";
import { sportLabel, SPORTS } from "../lib/sports";

export const PLAN_TABS = [["routines", "Woche"], ["trainings", "Trainings"]] as const;
type Kind = "routine" | "runPlan";
interface RowData { id: number; name: string; sub: string; detail: string; action: string; disabled?: boolean; open: () => void; run: () => void }

/** Kraftpläne und Ausdauer-Arten, gleich aufgebaut und gleich bedient. */
export function Trainings() {
  const routines = useLiveQuery(() => db.routines.orderBy("order").toArray(), []);
  const runPlans = useLiveQuery(() => db.runPlans.orderBy("order").toArray(), []);
  const counts = useLiveQuery(async () => {
    const m = new Map<number, number>();
    (await db.routineExercises.toArray()).forEach((r) => m.set(r.routineId, (m.get(r.routineId) ?? 0) + 1));
    return m;
  }, []);
  const zones = useZones();
  const [adding, setAdding] = useState(false);
  const [sorting, setSorting] = useState<Kind | null>(null);
  if (!routines || !runPlans || !counts) return null;

  const start = async (id: number) => {
    if (await db.drafts.get("current")) toast("Es läuft schon ein Training.");
    else await startWorkout(id);
    navigate("workout");
  };
  const log = async (id: number) => {
    // Steht die Art heute an, gehört der Eintrag zu diesem Termin
    const item = await openItemToday({ kind: "runPlan", id });
    navigate(item ? `run?item=${item.id}` : `run?plan=${id}`);
  };
  const move = async (kind: Kind, from: number, to: number) => {
    const ids = (kind === "routine" ? routines : runPlans).map((x) => x.id!);
    const table = kind === "routine" ? db.routines : db.runPlans;
    await db.transaction("rw", table, () => Promise.all(arrayMove(ids, from, to).map((id, order) => table.update(id, { order }))));
  };

  const list = (kind: Kind, title: string, empty: string, rows: RowData[]) => (
    <Section title={title} action={rows.length > 1 && (
      <button type="button" aria-pressed={sorting === kind} className="-my-2 min-h-11 text-sm font-semibold text-plate-ink" onClick={() => setSorting(sorting === kind ? null : kind)}>
        {sorting === kind ? "Fertig" : "Sortieren"}
      </button>
    )}>
      {!rows.length ? <Empty>{empty}</Empty> : (
        <Card>
          <ul className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={r.id} className="flex min-h-16 items-center gap-2 pr-2">
                <button type="button" onClick={r.open} className="flex min-w-0 flex-1 items-center gap-3 self-stretch py-2 pl-4 text-left">
                  <Marker kind={kind} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{r.name}{r.sub && <span className="font-normal text-soft"> · {r.sub}</span>}</span>
                    <span className="block text-xs text-soft">{r.detail}</span>
                  </span>
                </button>
                {sorting === kind ? (
                  <>
                    <button type="button" aria-label={`${r.name} nach oben`} disabled={i === 0} onClick={() => move(kind, i, i - 1)} className="h-11 w-11 text-soft disabled:opacity-25">▲</button>
                    <button type="button" aria-label={`${r.name} nach unten`} disabled={i === rows.length - 1} onClick={() => move(kind, i, i + 1)} className="h-11 w-11 text-soft disabled:opacity-25">▼</button>
                  </>
                ) : (
                  <Button className="min-h-11 px-3 text-plate-ink!" aria-label={`${r.name}: ${r.action}`} disabled={r.disabled} onClick={r.run}>{r.action}</Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Section>
  );

  return (
    <div>
      <Header title="Pläne" action={<button type="button" className="min-h-11 px-2 text-sm font-semibold text-plate-ink" onClick={() => setAdding(true)}>+ Neu</button>} />
      <PageTabs label="Pläne" tabs={PLAN_TABS} active="trainings" />
      {list("routine", "Krafttraining", "Noch kein Kraftplan. Leg oben mit „+ Neu“ deinen ersten an.", routines.map((r) => {
        const n = counts.get(r.id!) ?? 0;
        return { id: r.id!, name: r.name, sub: "", detail: n ? `${n} ${n === 1 ? "Übung" : "Übungen"}` : "Noch keine Übungen", action: "Start", disabled: !n, open: () => navigate(`routine/${r.id}`), run: () => start(r.id!) };
      }))}
      {list("runPlan", "Ausdauer", "Noch keine Ausdauer-Art. Leg oben mit „+ Neu“ z. B. „Zone 2“ oder „Longrun“ an.", runPlans.map((p) => (
        { id: p.id!, name: p.name, sub: sportLabel(p.sport), detail: describeTarget(p, zones), action: "Eintragen", open: () => navigate(`runplan/${p.id}`), run: () => log(p.id!) }
      )))}
      <Button variant="ghost" className="mt-6 w-full" onClick={() => navigate("planimport")}>Plan importieren</Button>
      <NewSheet open={adding} onClose={() => setAdding(false)} orders={{ routine: nextOrder(routines), runPlan: nextOrder(runPlans) }} />
    </div>
  );
}

const nextOrder = (list: { order: number }[]) => Math.max(-1, ...list.map((x) => x.order)) + 1;

function NewSheet({ open, onClose, orders }: { open: boolean; onClose: () => void; orders: Record<Kind, number> }) {
  const [type, setType] = useState<"gym" | Sport>("gym");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => { setName(""); setType("gym"); onClose(); };
  const create = async () => {
    const n = name.trim();
    if (!n) { toast(type === "gym" ? "Gib dem Plan einen Namen, z. B. Push." : "Gib der Art einen Namen, z. B. Zone 2."); return; }
    if (busy) return;
    setBusy(true);
    try {
      const to = type === "gym"
        ? `routine/${await db.routines.add({ name: n, order: orders.routine })}`
        : `runplan/${await db.runPlans.add({ ...RUN_PLAN_FIELD_DEFAULTS, sport: type, name: n, targetKind: "duration", targetValue: 45 * 60, paceMin: null, paceMax: null, order: orders.runPlan })}`;
      close();
      navigate(to);
    } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={close} title="Neues Training">
      <div className="grid gap-4">
        <Segments label="Was für ein Training?" value={type} cols={2} onChange={setType}
          options={[["gym", "Kraft"], ...SPORTS.map((s) => [s.id, s.label] as const)]} />
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} enterKeyHint="done"
            placeholder={type === "gym" ? "z. B. Push oder Ganzkörper A" : "z. B. Zone 2"} />
        </Field>
        <Button variant="plate" disabled={busy} onClick={create}>Anlegen</Button>
      </div>
    </Sheet>
  );
}

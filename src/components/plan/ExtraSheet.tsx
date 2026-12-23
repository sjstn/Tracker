import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";
import { startWorkout } from "../../db/repo";
import type { PlanItem } from "../../db/types";
import { navigate } from "../../lib/router";
import { sameRef } from "../../lib/schedule";
import { Button, Sheet } from "../ui";
import { Marker } from "./Marker";
import type { PlanNames } from "./names";

/** Einheit zusätzlich zum Plan. Was heute noch ansteht, fehlt hier: Das startet man auf seiner Karte. */
export function ExtraSheet({ open, onClose, names, planned }: { open: boolean; onClose: () => void; names: PlanNames; planned: PlanItem[] }) {
  const running = useLiveQuery(async () => !!(await db.drafts.get("current")), []);
  const routines = names.routines.filter((r) => !planned.some((i) => sameRef(i.ref, { kind: "routine", id: r.id! })));
  const begin = async (routineId: number | null) => {
    if (!(await db.drafts.get("current"))) await startWorkout(routineId, db, { planItemId: null });
    onClose();
    navigate("workout");
  };
  return (
    <Sheet open={open} onClose={onClose} title="Zusätzliche Einheit">
      <p className="mb-3 text-sm text-soft">Kommt zu heute dazu, dein Plan bleibt, wie er ist.</p>
      <h3 className="mb-1.5 text-sm font-semibold">Ausdauer</h3>
      <Button className="w-full" onClick={() => { onClose(); navigate("run"); }}>Ausdauer eintragen</Button>
      <h3 className="mt-5 mb-1.5 text-sm font-semibold">Krafttraining</h3>
      {running ? <p className="text-sm text-soft">Geht, sobald das laufende Training beendet ist.</p> : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface shadow-sm">
          {routines.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => begin(r.id!)} className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm font-medium">
                <Marker kind="routine" status="planned" /><span className="flex-1">{r.name}</span><span aria-hidden className="text-soft">›</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => begin(null)} className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm font-medium">
              <Marker kind="routine" status="planned" /><span className="flex-1">Freies Training</span><span aria-hidden className="text-soft">›</span>
            </button>
          </li>
        </ul>
      )}
    </Sheet>
  );
}

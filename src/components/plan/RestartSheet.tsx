import { useLiveQuery } from "dexie-react-hooks";
import { getSettings } from "../../db/db";
import type { TrainingRef } from "../../db/types";
import { restartAt, restartOptions, type RestartOption } from "../../lib/schedule";
import { Sheet } from "../ui";
import { planAction } from "./actions";
import { Marker } from "./Marker";
import { usePlanNames, type PlanNames } from "./names";

const joined = (names: PlanNames, refs: TrainingRef[]) => refs.map((r) => names.name(r)).join(" + ");

function afterText(names: PlanNames, o: RestartOption): string | null {
  if (!o.after) return null;
  const next = joined(names, o.after);
  if (o.restDaysBetween === 0) return `danach: ${next}`;
  if (o.restDaysBetween === 1) return `danach: Pause, dann ${next}`;
  return `danach: ${o.restDaysBetween} Tage Pause, dann ${next}`;
}

/** Wiedereinstieg: Heute beginnt der Plan beim gewählten Tag der Musterwoche. */
export function RestartSheet({ open, onClose, today }: { open: boolean; onClose: () => void; today: string }) {
  const settings = useLiveQuery(() => getSettings(), []);
  const names = usePlanNames();
  const options = settings ? restartOptions(settings.weekTemplate) : [];

  const pick = async (o: RestartOption) => {
    if (!names) return;
    onClose();
    await planAction((d, c) => restartAt(d, today, o.seq, c), `Plan startet heute bei ${joined(names, o.refs)}`);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Womit fängst du heute an?">
      <p className="mb-3 text-sm text-soft">Ab heute läuft dein Plan von hier in der gewohnten Reihenfolge weiter. Offene Termine aus den letzten Tagen gelten dann als ausgelassen.</p>
      {names && (
        <div className="grid gap-2 pb-2">
          {options.map((o) => (
            <button key={o.seq} type="button" onClick={() => pick(o)}
              className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-left shadow-sm active:bg-tint">
              <span className="flex flex-col gap-1">{o.refs.map((r, k) => <Marker key={k} kind={r.kind} status="planned" />)}</span>
              <span className="flex-1">
                <span className="block font-semibold">{joined(names, o.refs)}</span>
                {afterText(names, o) && <span className="block text-xs text-soft">{afterText(names, o)}</span>}
              </span>
              <span aria-hidden className="text-soft">›</span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

import type { Focus } from "../../db/types";
import { FOCUS_OPTIONS } from "../../lib/onboarding";
import { Marker } from "../plan/Marker";

const MARKERS: Record<Focus, ("routine" | "runPlan")[]> = { gym: ["routine"], cardio: ["runPlan"], hybrid: ["routine", "runPlan"] };

export function StepFocus({ value, onChange }: { value: Focus; onChange: (f: Focus) => void }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Was trainierst du?</h1>
      <p className="mt-1 text-sm text-soft">Danach richtet sich, was der Assistent fragt und was dir die Einführung zeigt. Alles andere bleibt in der App erreichbar.</p>
      <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Was trainierst du?">
        {FOCUS_OPTIONS.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
            className={`flex items-center gap-3 rounded-xl bg-surface p-4 text-left shadow-sm ${value === o.id ? "ring-2 ring-plate" : "border border-line"}`}>
            <span className="flex w-8 justify-center gap-1">{MARKERS[o.id].map((k) => <Marker key={k} kind={k} />)}</span>
            <span className="flex-1">
              <span className="block font-semibold">{o.title}</span>
              <span className="block text-sm text-soft">{o.text}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

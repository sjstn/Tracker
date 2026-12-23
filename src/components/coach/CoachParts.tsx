import { useState } from "react";
import { dismissCoachHint } from "../../db/coach";
import type { CoachTargets } from "../../db/types";
import { easyPercent, status, type Hint, type Status, type WeekInput } from "../../lib/coach";
import { Button, Card, Sheet, toast } from "../ui";

const mins = (sec: number) => Math.round(sec / 60);

/** Kurzzeile: „95 von 150 min · 2 von 2–4× Kraft“ bzw. für die Musterwoche „150 min Ausdauer · 85 % locker · 3× Kraft“. */
export function summaryLine(input: WeekInput, t: CoachTargets): string {
  if (input.mode === "plan") {
    const p = input.planned;
    const easy = easyPercent(p);
    return [`${mins(p.enduranceSec)} min Ausdauer`, easy !== null ? `${easy} % locker` : null, `${p.strength}× Kraft`].filter(Boolean).join(" · ");
  }
  const a = input.actual;
  return `${mins(a.enduranceSec)} von ${t.enduranceMin} min · ${a.strength} von ${t.strengthMin}–${t.strengthMax}× Kraft`;
}

const STATUS_TEXT: Record<Status, string> = { ok: "im Rahmen", onTrack: "auf Kurs", low: "zu wenig", high: "zu viel" };
const STATUS_CLS: Record<Status, string> = { ok: "text-ok", onTrack: "text-soft", low: "text-danger", high: "text-danger" };

/** Balken: Eingetragenes kräftig, noch Geplantes hell, Zielbereich als Rahmen. */
export function Bar({ label, actual, planned, lo, hi, unit = "", showStatus = true }: {
  label: string; actual: number; planned: number; lo: number; hi: number | null; unit?: string; showStatus?: boolean;
}) {
  const st = status(actual, planned, lo, hi);
  const scale = Math.max(hi ?? lo * 1.25, actual + planned, 1) * 1.1;
  const w = (v: number) => `${Math.min(100, (v / scale) * 100)}%`;
  const range = hi !== null ? `${lo}–${hi}` : `${lo}`;
  return (
    <div className="py-2">
      <div className="flex items-baseline gap-2 text-sm">
        <span className="flex-1 font-medium">{label}</span>
        <span className="tnum">
          <b className="font-semibold">{actual}</b>{planned > 0 && <span className="text-soft"> +{planned} geplant</span>}
          <span className="text-soft"> / {range}{unit}</span>
        </span>
      </div>
      <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className="absolute inset-y-0 bg-ok/15" style={{ left: w(lo), width: hi !== null ? `calc(${w(hi)} - ${w(lo)})` : "100%" }} />
        <div className={`absolute inset-y-0 left-0 rounded-full ${st === "high" ? "bg-danger" : "bg-plate"}`} style={{ width: w(actual) }} />
        {planned > 0 && <div className="absolute inset-y-0 rounded-r-full bg-plate/30" style={{ left: w(actual), width: `calc(${w(actual + planned)} - ${w(actual)})` }} />}
      </div>
      {showStatus && <p className={`mt-1 text-xs ${STATUS_CLS[st]}`}>{STATUS_TEXT[st]}</p>}
    </div>
  );
}

/** Hinweise mit Wegtippen: in der Woche „Diese Woche“ oder „Für diesen Plan“, beim Plan-Check direkt „Passt so“. */
export function HintList({ hints, mode, monday, limit }: { hints: Hint[]; mode: "week" | "plan"; monday: string; limit?: number }) {
  const [ask, setAsk] = useState<Hint | null>(null);
  const dismiss = (h: Hint, scope: "week" | "plan") => {
    setAsk(null);
    dismissCoachHint(h, scope, monday).then(
      () => toast(scope === "week" ? "Für diese Woche ausgeblendet" : "Für diesen Plan ausgeblendet"),
      () => toast("Konnte nicht gespeichert werden."),
    );
  };
  const onHide = (h: Hint) => {
    if (mode === "plan") dismiss(h, "plan");
    else if (h.planValue === null) dismiss(h, "week");
    else setAsk(h);
  };
  return (
    <>
      <ul className="grid gap-2">
        {hints.slice(0, limit).map((h) => (
          <li key={h.key}>
            <Card className={`p-3 ${h.tone === "over" ? "border-danger/40" : ""}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{h.title}</p>
                  <p className="mt-0.5 text-sm text-soft">{h.text}</p>
                </div>
                <button type="button" onClick={() => onHide(h)} className="min-h-9 shrink-0 rounded-lg px-2 text-sm font-semibold text-plate-ink hover:bg-surface-2">
                  {mode === "plan" ? "Passt so" : "Ausblenden"}
                </button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <Sheet open={!!ask} onClose={() => setAsk(null)} title="Hinweis ausblenden">
        <p className="mb-3 text-sm text-soft">{ask?.title}</p>
        <div className="grid gap-2 pb-2">
          <Button variant="plate" onClick={() => ask && dismiss(ask, "week")}>Nur diese Woche</Button>
          <Button onClick={() => ask && dismiss(ask, "plan")}>Für diesen Plan</Button>
          <p className="text-xs text-soft">„Für diesen Plan“ gilt, bis du die Musterwoche an dieser Stelle änderst.</p>
        </div>
      </Sheet>
    </>
  );
}

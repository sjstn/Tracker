import type { Sport } from "../db/types";
import { addRow, blankRow, intervalUnit, rowKm, rowSeconds, type IntervalBy, type IntervalRow } from "../lib/intervals";
import { tempo } from "../lib/sports";
import { Button, Card, NumberInput } from "./ui";

/** Intervall-Einheiten untereinander, „+“ fügt die nächste an. only = Planen mit nur einem Wert je Einheit. */
export function IntervalList({ sport, rows, onChange, addBy, only }: {
  sport: Sport; rows: IntervalRow[]; onChange: (rows: IntervalRow[]) => void; addBy: IntervalBy; only?: IntervalBy;
}) {
  const unit = intervalUnit(sport);
  const showDist = only !== "duration", showTime = only !== "distance", showTempo = !only;
  const cols = ["1.25rem", ...(showDist ? ["minmax(0,1fr)"] : []), ...(showTime ? (only ? ["minmax(0,1fr)", "minmax(0,1fr)"] : ["3.25rem", "3.25rem"]) : []), ...(showTempo ? ["3rem"] : []), "2.25rem"].join(" ");
  const set = (i: number, patch: Partial<IntervalRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => { const rest = rows.filter((_, j) => j !== i); onChange(rest.length ? rest : [blankRow()]); };
  const tempoUnit = tempo(sport, 1, 1)!.unit;

  return (
    <div>
      <Card className="p-2.5">
        <div className="grid items-center gap-1.5" style={{ gridTemplateColumns: cols }}>
          <div aria-hidden className="contents text-xs text-soft [&>span]:px-1">
            <span />
            {showDist && <span>{unit === "m" ? "Meter" : "km"}</span>}
            {showTime && <><span>Min</span><span>Sek</span></>}
            {showTempo && <span className="text-right whitespace-nowrap">{tempoUnit}</span>}
            <span />
          </div>
          {rows.map((r, i) => {
            const n = i + 1;
            return (
              <div key={i} role="group" aria-label={`Einheit ${n}`} className="contents">
                <span aria-hidden className="text-center text-sm font-semibold text-soft tnum">{n}</span>
                {showDist && <NumberInput aria-label={`Einheit ${n}: Distanz in ${unit}`} decimal={unit === "km"} placeholder={unit === "m" ? "800" : "5,0"}
                  value={r.dist} onChange={(dist) => set(i, { dist })} className="min-w-0 px-2 tnum" />}
                {showTime && (
                  <>
                    <NumberInput aria-label={`Einheit ${n}: Minuten`} decimal={false} placeholder="–" value={r.min} onChange={(min) => set(i, { min })} className="min-w-0 px-2 tnum" />
                    <NumberInput aria-label={`Einheit ${n}: Sekunden`} decimal={false} placeholder="–" value={r.sec} onChange={(sec) => set(i, { sec })} className="min-w-0 px-2 tnum" />
                  </>
                )}
                {showTempo && <span className="text-right text-sm font-medium tnum">{tempo(sport, rowKm(sport, r), rowSeconds(r))?.value ?? ""}</span>}
                <button type="button" aria-label={`Einheit ${n} löschen`} onClick={() => remove(i)}
                  className="flex h-10 w-9 items-center justify-center rounded-lg text-soft hover:bg-surface-2">✕</button>
              </div>
            );
          })}
        </div>
      </Card>
      <Button className="mt-2 w-full" onClick={() => onChange(addRow(rows, addBy))}><span aria-hidden className="mr-1.5 text-lg leading-none">+</span>Einheit hinzufügen</Button>
    </div>
  );
}

/** Eine Pause für alle Einheiten. */
export function PauseFields({ value, onChange }: { value: { min: string; sec: string }; onChange: (v: { min: string; sec: string }) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Pause dazwischen <span className="font-normal text-soft">(optional)</span></legend>
      <div className="grid grid-cols-2 gap-2">
        <NumberInput decimal={false} aria-label="Pause: Minuten" placeholder="Min" value={value.min} onChange={(min) => onChange({ ...value, min })} className="tnum" />
        <NumberInput decimal={false} aria-label="Pause: Sekunden" placeholder="Sek" value={value.sec} onChange={(sec) => onChange({ ...value, sec })} className="tnum" />
      </div>
    </fieldset>
  );
}

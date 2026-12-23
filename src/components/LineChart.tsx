import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { nearestPoint, valueScale } from "../lib/chart";
import { fmt, niceDate } from "../lib/format";

/** note: Zusatz beim Antippen, z. B. der Puls zur Pace */
export interface Point { date: string; value: number; note?: string }

interface Props {
  points: Point[];
  unit: string;
  color?: string;
  height?: number;
  /** Wert mit Einheit; Standard: Zahl + unit */
  format?: (v: number) => string;
  /** Kleinster Wert oben, z. B. Pace: oben = schneller */
  invert?: boolean;
  /** Obersten Wert hervorheben */
  highlight?: boolean;
  /** Hinterlegter Bereich, z. B. die Pulszone */
  band?: { min: number; max: number };
  /** Gemeinsame Zeitachse für mehrere Diagramme untereinander */
  range?: [string, string];
}

/** Schlanker Verlaufsgraph ohne Bibliothek. Punkte werden nach Datum verteilt, Antippen zeigt den Wert. */
export function LineChart({ points, unit, color = "var(--plate-ink)", height = 150, format = (v) => `${fmt(v)} ${unit}`, invert, highlight = true, band, range }: Props) {
  const [picked, setPicked] = useState<{ i: number; key: string } | null>(null);
  if (points.length < 2) {
    return <p className="text-sm text-soft">Der Verlauf erscheint ab zwei Einträgen.</p>;
  }
  const W = 340, H = height, padL = 6, padR = 6, padT = 14, padB = 22;
  const ts = points.map((p) => new Date(p.date).getTime());
  const [d0, d1] = range ?? [points[0].date, points[points.length - 1].date];
  const t0 = new Date(d0).getTime(), t1 = new Date(d1).getTime();
  const scale = valueScale(points.map((p) => p.value), { invert, include: band && [band.min, band.max] });
  const xs = ts.map((t) => padL + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (W - padL - padR));
  const y = (v: number) => padT + scale.at(v) * (H - padT - padB);
  const d = points.map((p, i) => `${i ? "L" : "M"}${xs[i].toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  const vs = points.map((p) => p.value);
  const bestI = highlight ? vs.indexOf(invert ? Math.min(...vs) : Math.max(...vs)) : -1;
  // Kommt ein Eintrag dazu oder fällt weg, passt die Auswahl nicht mehr
  const key = `${points.length}|${points[0].date}|${last.date}`;
  const active = picked?.key === key ? picked.i : null;
  const shown = active === null ? null : points[active];

  // Beschriftung dorthin, wo die Kurve gerade nicht verläuft
  const rising = y(last.value) < y(points[0].value);
  const left = { x: padL, textAnchor: "start" } as const, right = { x: W - padR, textAnchor: "end" } as const;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = nearestPoint(points.map((p, i) => ({ x: xs[i], y: y(p.value) })), ((e.clientX - box.left) / box.width) * W, ((e.clientY - box.top) / box.height) * H);
    setPicked({ i: at, key });
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    setPicked({ i: Math.min(points.length - 1, Math.max(0, (active ?? points.length) + step)), key });
  };

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full touch-pan-y" role="img" tabIndex={0}
        onMouseDown={(e) => e.preventDefault() /* Tippen soll keinen Fokusrahmen zeigen */}
        onPointerDown={pick} onPointerMove={pick} onKeyDown={onKey}
        aria-label={`Verlauf von ${format(points[0].value)} auf ${format(last.value)}`}>
        {band && <rect x={padL} width={W - padL - padR} y={y(band.max)} height={y(band.min) - y(band.max)} fill={color} opacity="0.12" />}
        <line x1={padL} x2={W - padR} y1={y(scale.top)} y2={y(scale.top)} stroke="var(--line)" strokeDasharray="3 4" />
        <line x1={padL} x2={W - padR} y1={y(scale.bottom)} y2={y(scale.bottom)} stroke="var(--line)" strokeDasharray="3 4" />
        {active !== null && <line x1={xs[active]} x2={xs[active]} y1={padT} y2={H - padB} stroke="var(--ink-soft)" strokeWidth="1" />}
        <text {...(rising ? left : right)} y={y(scale.top) - 4} fontSize="11" fill="var(--ink-soft)">{format(scale.top)}</text>
        <text {...(rising ? right : left)} y={y(scale.bottom) - 4} fontSize="11" fill="var(--ink-soft)">{format(scale.bottom)}</text>
        <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => <circle key={i} cx={xs[i]} cy={y(p.value)} r={i === bestI || i === active ? 4.5 : 2.5} fill={i === bestI ? "var(--pr)" : color} />)}
        <text x={padL} y={H - 4} fontSize="11" fill="var(--ink-soft)">{niceDate(d0)}</text>
        <text x={W - padR} y={H - 4} textAnchor="end" fontSize="11" fill="var(--ink-soft)">{niceDate(d1)}</text>
      </svg>
      <figcaption aria-live="polite" className="mt-1 min-h-4 text-xs text-soft tnum">
        {shown ? <>{niceDate(shown.date)}: <b className="font-semibold text-ink">{format(shown.value)}</b>{shown.note && `, ${shown.note}`}</> : "Tippe auf die Kurve, um einzelne Werte zu sehen."}
      </figcaption>
    </figure>
  );
}

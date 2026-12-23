import type { KeyboardEvent, PointerEvent } from "react";
import { linePath, valueScale } from "../lib/chart";
import { MONTHS } from "../lib/weeks";
import { segments } from "../lib/trend";

const DAY = 86_400_000;
const time = (d: string) => new Date(`${d}T12:00:00`).getTime();

interface Props {
  /** Tage der Einheiten, aufsteigend; gemeinsam für alle Diagramme eines Verlaufs */
  dates: string[];
  /** Sichtbarer Zeitraum, damit Tempo und Puls dieselbe Achse haben */
  from: string;
  to: string;
  values: (number | null)[];
  trend: (number | null)[];
  format: (v: number) => string;
  color: string;
  /** Kleinster Wert oben, z. B. Pace */
  invert?: boolean;
  /** Hinterlegter Bereich, z. B. die Pulszone */
  band?: { min: number; max: number };
  height?: number;
  /** Monate unter dem Diagramm */
  axis?: boolean;
  active: number | null;
  onPick: (i: number) => void;
  label: string;
}

/** Einzelne Einheiten als blasse Punkte, darüber die Trendlinie; über lange Pausen keine Linie. */
export function TrendChart({ dates, from, to, values, trend, format, color, invert, band, height = 120, axis, active, onPick, label }: Props) {
  const W = 340, padL = 4, padR = 4, padT = 16, padB = axis ? 30 : 16;
  const H = height + padB;
  const t0 = time(from), t1 = Math.max(time(to), t0 + DAY);
  const x = (d: string) => padL + ((time(d) - t0) / (t1 - t0)) * (W - padL - padR);
  const xs = dates.map(x);
  const known = values.filter((v): v is number => v !== null);
  if (!known.length) return null;
  const scale = valueScale(known, { invert, include: band ? [band.min, band.max] : [] });
  // Etwas Luft oben und unten, damit Punkte nicht am Rand kleben
  const y = (v: number) => padT + (0.06 + scale.at(v) * 0.88) * (height - padT);
  const ys = values.map((v) => (v === null ? null : y(v)));
  const yt = trend.map((v) => (v === null ? null : y(v)));
  const parts = segments(dates);

  // Monatsanfänge als Achse; bei langen Zeiträumen nur jeder zweite bis dritte
  const months: { x: number; text: string }[] = [];
  if (axis) {
    const start = new Date(t0);
    for (let m = new Date(start.getFullYear(), start.getMonth() + 1, 1); m.getTime() <= t1; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
      const iso = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-01`;
      months.push({ x: x(iso), text: m.getMonth() === 0 ? String(m.getFullYear()) : MONTHS[m.getMonth()] });
    }
  }
  const every = Math.max(1, Math.ceil(months.length / 6));

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    xs.forEach((v, i) => { if (Math.abs(v - px) < Math.abs(xs[best] - px)) best = i; });
    onPick(best);
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    onPick(Math.min(dates.length - 1, Math.max(0, (active ?? dates.length) + step)));
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full touch-pan-y" role="img" tabIndex={0} aria-label={label}
      onMouseDown={(e) => e.preventDefault()} onPointerDown={pick} onPointerMove={pick} onKeyDown={onKey}>
      {band && <rect x={padL} width={W - padL - padR} y={Math.min(y(band.min), y(band.max))} height={Math.abs(y(band.min) - y(band.max))} fill={color} opacity="0.1" />}
      <line x1={padL} x2={W - padR} y1={y(scale.top)} y2={y(scale.top)} stroke="var(--line)" strokeDasharray="3 4" />
      <line x1={padL} x2={W - padR} y1={y(scale.bottom)} y2={y(scale.bottom)} stroke="var(--line)" strokeDasharray="3 4" />
      <text x={padL} y={y(scale.top) - 4} fontSize="11" fill="var(--ink-soft)">{format(scale.top)}</text>
      <text x={padL} y={y(scale.bottom) + 13} fontSize="11" fill="var(--ink-soft)">{format(scale.bottom)}</text>
      {months.map((m, i) => i % every === 0 && (
        <g key={i}>
          <line x1={m.x} x2={m.x} y1={padT} y2={height} stroke="var(--line)" strokeWidth="0.5" />
          <text x={m.x + 2} y={H - 3} fontSize="10" fill="var(--ink-soft)">{m.text}</text>
        </g>
      ))}
      {active !== null && <line x1={xs[active]} x2={xs[active]} y1={padT} y2={height} stroke="var(--ink-soft)" strokeWidth="1" />}
      {ys.map((v, i) => v !== null && <circle key={i} cx={xs[i]} cy={v} r={i === active ? 4.5 : 2.5} fill={color} opacity={i === active ? 1 : 0.35} />)}
      {parts.map(([a, b]) => {
        const seg = yt.slice(a, b + 1);
        if (seg.filter((v) => v !== null).length < 2) return null;
        return <path key={a} d={linePath(xs.slice(a, b + 1), seg)} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />;
      })}
    </svg>
  );
}

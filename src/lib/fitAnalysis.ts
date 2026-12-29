import type { HrZone, Interval, PlanDay, Run, RunPlan, Sport, SwimStyle } from "../db/types";
import type { ZoneBounds } from "./hrZones";

/* Auswertung einer Garmin-Aktivität, unabhängig vom FIT-SDK: Zeit in Zonen, Zone der Einheit, Intervalle, passende Art. */

export interface FitLap {
  seconds: number;
  km: number;
  avgHr: number | null;
  /** Aus strukturierten Trainings: active, rest, warmup, cooldown, recovery, interval */
  intensity: string | null;
}

export interface FitActivity {
  /** Eindeutig je Aktivität (Startzeit + Gerät) */
  key: string;
  /** Lokaler Tag YYYY-MM-DD */
  date: string;
  /** ISO-Startzeit */
  start: string;
  sport: Sport;
  swimStyle: SwimStyle | null;
  poolLength: 25 | 50 | null;
  laps: number | null;
  /** Bewegungszeit ohne Pausen */
  seconds: number;
  km: number;
  avgHr: number | null;
  /** Puls je Messpunkt: Sekunden seit Start, Schläge */
  hr: { t: number; hr: number }[];
  lapList: FitLap[];
  /** Nur Laufen: zurückgelegte Meter je Messpunkt (Sekunden seit Start), für Bestzeiten */
  track?: { t: number; m: number }[];
  /** Zonen, mit denen die Uhr gerechnet hat (z. B. nach Laktatschwelle): sechs Grenzen, Sekunden je Zone */
  watchZones?: { bounds: ZoneBounds; seconds: number[] | null } | null;
}

export const zoneOf = (hr: number, bounds: ZoneBounds): HrZone => {
  for (const z of [5, 4, 3, 2] as const) if (hr >= bounds[z - 1]) return z;
  return 1;
};

/** Sekunden je Zone aus der Pulskurve. Jeder Messpunkt gilt bis zum nächsten, höchstens 10 s (Lücken, Pausen). */
export function zoneSeconds(hr: FitActivity["hr"], bounds: ZoneBounds): number[] {
  const out = [0, 0, 0, 0, 0];
  for (let i = 0; i < hr.length - 1; i++) {
    const dt = Math.min(10, Math.max(0, hr[i + 1].t - hr[i].t));
    out[zoneOf(hr[i].hr, bounds) - 1] += dt;
  }
  return out.map(Math.round);
}

/** Zone der Einheit: zeitgewichteter Median des Pulses ohne die ersten 3 Minuten (der Puls braucht, bis er oben ist). */
export function detectZone(hr: FitActivity["hr"], bounds: ZoneBounds): HrZone | null {
  if (hr.length < 2) return null;
  const end = hr[hr.length - 1].t;
  const skip = end > 600 ? 180 : 0;
  const weighted: { hr: number; w: number }[] = [];
  for (let i = 0; i < hr.length - 1; i++) {
    if (hr[i].t < skip) continue;
    weighted.push({ hr: hr[i].hr, w: Math.min(10, Math.max(0, hr[i + 1].t - hr[i].t)) });
  }
  const total = weighted.reduce((t, x) => t + x.w, 0);
  if (!total) return null;
  weighted.sort((a, b) => a.hr - b.hr);
  let acc = 0;
  for (const x of weighted) { acc += x.w; if (acc >= total / 2) return zoneOf(x.hr, bounds); }
  return null;
}

const WORK = new Set(["active", "interval"]);
const REST = new Set(["rest", "recovery"]);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/** Intervalle aus den Runden: strukturiertes Training (Arbeit/Pause) oder abwechselnd schnelle und langsame Runden. */
export function detectIntervals(laps: FitLap[]): { intervals: Interval[]; pauseSeconds: number | null } | null {
  const structured = laps.some((l) => l.intensity && REST.has(l.intensity));
  let work: FitLap[] = [];
  let rest: FitLap[] = [];
  if (structured) {
    work = laps.filter((l) => l.intensity && WORK.has(l.intensity));
    rest = laps.filter((l) => l.intensity && REST.has(l.intensity));
  } else {
    // Manuelle Runden: schnell (Arbeit) und langsam oder stehend (Pause) im Wechsel. Gleichmäßige Auto-Runden fallen raus.
    const inner = laps.length > 4 ? laps.slice(1, -1) : laps; // Ein- und Auslaufen
    const paced = inner.filter((l) => l.seconds > 0);
    if (paced.length < 4) return null;
    const pace = (l: FitLap) => (l.km > 0.01 ? l.seconds / l.km : Infinity);
    // Größte Lücke zwischen den sortierten Tempi trennt schnelle von langsamen Runden
    const sorted = [...paced].sort((x, y) => pace(x) - pace(y));
    let cut = -1, gap = 1;
    for (let i = 0; i < sorted.length - 1; i++) {
      const ratio = pace(sorted[i + 1]) / pace(sorted[i]);
      if (ratio > gap) { gap = ratio; cut = i; }
    }
    if (cut < 0 || gap < 1.2) return null;
    work = sorted.slice(0, cut + 1);
    rest = sorted.slice(cut + 1);
    // Wechsel prüfen: auf eine schnelle Runde folgt meist eine langsame
    const isWork = (l: FitLap) => work.includes(l);
    let switches = 0;
    for (let i = 1; i < paced.length; i++) if (isWork(paced[i]) !== isWork(paced[i - 1])) switches++;
    work = paced.filter(isWork); // wieder in zeitlicher Reihenfolge
    if (work.length < 2 || rest.length < 1 || switches < work.length) return null;
  }
  if (work.length < 2 || rest.length < 1) return null;
  return {
    intervals: work.map((l) => ({ km: Math.round(l.km * 1000) / 1000, seconds: Math.round(l.seconds) })),
    pauseSeconds: Math.round(median(rest.map((l) => l.seconds))),
  };
}

export interface Recognized {
  zone: HrZone | null;
  zoneSeconds: number[] | null;
  intervals: Interval[] | null;
  pauseSeconds: number | null;
  /** Anteil Zone 1–2 an der Zeit mit Puls, 0–100 */
  easyPercent: number | null;
  /** Zonen kommen von der Uhr statt aus der Max-HF der App */
  watchZones: boolean;
}

/** Die Zonen der Uhr in der Datei gehen vor: Garmin Connect zeigt dieselben, und sie können nach Laktatschwelle eingestellt sein. */
export function recognize(a: FitActivity, zones: ZoneBounds | null): Recognized {
  const iv = detectIntervals(a.lapList);
  const watch = a.watchZones ?? null;
  const scale = watch ? watch.bounds : zones;
  const fromWatch = watch?.seconds && watch.seconds.some((x) => x > 0) ? watch.seconds : null;
  const zs = fromWatch ?? (scale && a.hr.length > 1 ? zoneSeconds(a.hr, scale) : null);
  const total = zs ? zs.reduce((t, x) => t + x, 0) : 0;
  return {
    watchZones: !!watch,
    zone: scale ? detectZone(a.hr, scale) : null,
    zoneSeconds: zs && total > 0 ? zs : null,
    intervals: iv?.intervals ?? null,
    pauseSeconds: iv?.pauseSeconds ?? null,
    easyPercent: zs && total > 0 ? Math.round(((zs[0] + zs[1]) / total) * 100) : null,
  };
}

/* ---------- Bestzeiten ---------- */

export const BEST_DISTANCES: { km: number; label: string }[] = [
  { km: 1, label: "1 km" }, { km: 5, label: "5 km" }, { km: 10, label: "10 km" },
  { km: 21.0975, label: "Halbmarathon" }, { km: 42.195, label: "Marathon" },
];
/** Schneller als 2:30 /km ist ein GPS-Sprung, keine Bestzeit. */
const FASTEST_PACE = 150;

/**
 * Schnellste Zeit je Strecke innerhalb einer Aktivität, auch mitten in einem längeren Lauf.
 * Gleitendes Fenster über die Strecke, der Startpunkt wird zwischen zwei Messpunkten interpoliert.
 */
export function bestEfforts(track: { t: number; m: number }[], distances = BEST_DISTANCES.map((d) => d.km)): { km: number; seconds: number }[] {
  const out: { km: number; seconds: number }[] = [];
  if (track.length < 2) return out;
  for (const km of distances) {
    const D = km * 1000;
    if (track[track.length - 1].m - track[0].m < D) continue;
    let best = Infinity;
    let j = 0;
    for (let i = 1; i < track.length; i++) {
      const end = track[i].m;
      while (j + 1 < i && end - track[j + 1].m >= D) j++;
      if (end - track[j].m < D) continue;
      const a = track[j], b = track[j + 1];
      const startM = end - D;
      const start = b.m > a.m ? a.t + ((b.t - a.t) * (startM - a.m)) / (b.m - a.m) : a.t;
      best = Math.min(best, track[i].t - start);
    }
    if (Number.isFinite(best) && best / km >= FASTEST_PACE) out.push({ km, seconds: Math.round(best) });
  }
  return out;
}

const sameKm = (a: number, b: number) => Math.abs(a - b) < 0.001;
/** Bestzeit einer Einheit für eine Strecke, sonst null. */
export const bestFor = (run: Pick<Run, "bests">, km: number) => run.bests?.find((b) => sameKm(b.km, km))?.seconds ?? null;

/** Beste Zeit je Strecke über alle Einheiten, mit Tag und Einheit. */
export function personalBests(runs: Run[]): { km: number; label: string; seconds: number; date: string; runId: number | undefined }[] {
  return BEST_DISTANCES.flatMap((d) => {
    let top: Run | null = null, sec = Infinity;
    for (const r of runs) {
      const s = r.sport === "run" ? bestFor(r, d.km) : null;
      if (s !== null && (s < sec || (s === sec && top && r.date < top.date))) { sec = s; top = r; }
    }
    return top ? [{ km: d.km, label: d.label, seconds: sec, date: top.date, runId: top.id }] : [];
  });
}

export interface PlanMatch {
  runPlanId: number | null;
  planItemId: string | null;
  /** Geplante Art an dem Tag, wenn sie nicht zur erkannten Einheit passt */
  plannedOther: string | null;
}

/** Höchstens so weit (anteilig) darf eine Einheit vom Ziel der Art abweichen, um ohne passende Zone zugeordnet zu werden. */
export const NEAR_TARGET = 0.5;

/** Abstand der Einheit zum Ziel der Art: 0 = genau das Ziel, 1 = doppelt bzw. gar nichts. Ohne Dauer- oder Distanzziel neutral. */
export function targetDistance(p: Pick<RunPlan, "targetKind" | "targetValue">, a: { km?: number; seconds?: number }): number {
  const NEUTRAL = 0.3;
  if (!(p.targetValue > 0)) return NEUTRAL;
  if (p.targetKind === "duration" && a.seconds) return Math.abs(a.seconds - p.targetValue) / p.targetValue;
  if (p.targetKind === "distance" && a.km) return Math.abs(a.km - p.targetValue) / p.targetValue;
  return NEUTRAL;
}

/**
 * Passende Art in dieser Reihenfolge:
 * 1. heute geplant und passend (Zone bzw. Intervalle, oder Art ohne Zone mit Ziel in der Nähe),
 * 2. passende Zone mit Ziel in der Nähe, 3. Art ohne Zone mit Ziel in der Nähe, 4. passende Zone überhaupt.
 * Innerhalb einer Stufe gewinnt das nächste Ziel. Passt nichts, bleibt die Einheit ohne Art, statt einen fremden Verlauf zu verfälschen.
 */
export function matchPlan(
  a: Pick<FitActivity, "date" | "sport"> & Partial<Pick<FitActivity, "km" | "seconds">>,
  r: Pick<Recognized, "zone" | "intervals">, plans: RunPlan[], planDays: PlanDay[], taken: Set<string> = new Set(),
): PlanMatch {
  const same = plans.filter((p) => p.sport === a.sport);
  const open = (planDays.find((d) => d.date === a.date)?.items ?? [])
    .filter((i) => i.status === "planned" && i.ref.kind === "runPlan" && !taken.has(i.id));
  const openFor = (id: number) => open.find((i) => i.ref.id === id) ?? null;
  const fits = (p: RunPlan) => r.intervals ? p.targetKind === "intervals" : p.targetKind !== "intervals" && (r.zone !== null && p.hrZone === r.zone);
  const loose = (p: RunPlan) => !r.intervals && p.targetKind !== "intervals" && p.hrZone === null;
  const near = (p: RunPlan) => targetDistance(p, a) <= NEAR_TARGET;
  const tier = (p: RunPlan) =>
    openFor(p.id!) && (fits(p) || (loose(p) && near(p))) ? 0
    : fits(p) && near(p) ? 1 : loose(p) && near(p) ? 2 : fits(p) ? 3 : null;
  const plan = same
    .map((p) => ({ p, t: tier(p), d: targetDistance(p, a) }))
    .filter((x): x is { p: RunPlan; t: number; d: number } => x.t !== null)
    .sort((x, y) => x.t - y.t || x.d - y.d || x.p.order - y.p.order)[0]?.p ?? null;
  const item = plan ? openFor(plan.id!) : null;
  const other = !item ? open.find((i) => same.some((p) => p.id === i.ref.id)) : undefined;
  return { runPlanId: plan?.id ?? null, planItemId: item?.id ?? null, plannedOther: other ? other.label : null };
}

/** Zone einer gespeicherten Einheit: Median aus den Zonen-Sekunden, sonst aus dem Durchschnittspuls. */
export function storedZone(run: Pick<Run, "zoneSeconds" | "avgHr">, bounds: ZoneBounds | null): HrZone | null {
  const zs = run.zoneSeconds;
  const total = zs ? zs.reduce((t, x) => t + x, 0) : 0;
  if (zs && total > 0) {
    let acc = 0;
    for (let i = 0; i < zs.length; i++) { acc += zs[i]; if (acc >= total / 2) return (i + 1) as HrZone; }
  }
  return run.avgHr && bounds ? zoneOf(run.avgHr, bounds) : null;
}

/** Schon importiert (gleiche Datei) oder vermutlich von Hand eingetragen (gleicher Tag, Sportart, ähnliche Dauer). */
export function findExisting(a: Pick<FitActivity, "key" | "date" | "sport" | "seconds">, runs: Run[]): { run: Run; kind: "imported" | "manual" } | null {
  const imported = runs.find((r) => r.fitKey === a.key);
  if (imported) return { run: imported, kind: "imported" };
  const manual = runs.find((r) => !r.fitKey && r.date === a.date && r.sport === a.sport && Math.abs(r.seconds - a.seconds) <= Math.max(180, a.seconds * 0.15));
  return manual ? { run: manual, kind: "manual" } : null;
}

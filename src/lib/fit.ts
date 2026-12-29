import { Decoder, Stream } from "@garmin/fitsdk";
import type { Sport, SwimStyle } from "../db/types";
import { isoDate } from "./format";
import { validBounds } from "./hrZones";
import type { FitActivity, FitLap } from "./fitAnalysis";

/* Garmin-.fit lesen. Wird erst beim Import geladen, weil das SDK groß ist. */

export type FitResult = { ok: true; activity: FitActivity } | { ok: false; reason: string };

type Msg = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const date = (v: unknown): Date | null => (v instanceof Date && !Number.isNaN(v.getTime()) ? v : null);

const SKIP: Record<string, string> = {
  training: "Krafttraining trägst du direkt in der App ein.",
  walking: "Gehen wird nicht erfasst.",
  hiking: "Wandern wird nicht erfasst.",
};

function mapSport(sport: unknown, sub: unknown): Sport | null {
  if (sport === "running") return "run";
  if (sport === "cycling") return sub === "indoorCycling" || sub === "spin" || sub === "virtualActivity" ? "bike_indoor" : "bike_outdoor";
  if (sport === "swimming") return "swim";
  if (sport === "fitnessEquipment" && (sub === "indoorCycling" || sub === "spin")) return "bike_indoor";
  if (sport === "fitnessEquipment" && (sub === "treadmill" || sub === "indoorRunning")) return "run";
  return null;
}

const STROKES: Record<string, SwimStyle> = { freestyle: "freestyle", breaststroke: "breaststroke", backstroke: "backstroke", butterfly: "butterfly" };

/** Häufigster Stil der aktiven Bahnen; unter 80 % „gemischt“. */
function swimStyle(lengths: Msg[]): SwimStyle | null {
  const active = lengths.filter((l) => l.lengthType === "active");
  if (!active.length) return null;
  const count = new Map<string, number>();
  for (const l of active) count.set(String(l.swimStroke), (count.get(String(l.swimStroke)) ?? 0) + 1);
  const [top, n] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  return n / active.length >= 0.8 && STROKES[top] ? STROKES[top] : "mixed";
}

/**
 * Zonen der Uhr aus time_in_zone zur Session. hrZoneHighBoundary hat sechs Werte: die Obergrenze von „unter Zone 1“,
 * dann Z1 bis Z5. timeInHrZone hat dazu passend „unter Zone 1“ plus Z1–Z5; „unter Zone 1“ zählt die App zu Zone 1.
 */
function watchZones(m: Record<string, Msg[] | undefined>): FitActivity["watchZones"] {
  const tiz = (m.timeInZoneMesgs ?? []).find((t) => t.referenceMesg === "session") ?? null;
  const bounds = validBounds(Array.isArray(tiz?.hrZoneHighBoundary) ? (tiz.hrZoneHighBoundary as unknown[]).slice(0, 6) : null);
  if (!bounds) return null;
  const raw = Array.isArray(tiz?.timeInHrZone) ? (tiz.timeInHrZone as unknown[]).map((x) => num(x) ?? 0) : [];
  const seconds = raw.length >= 6 ? [raw[0] + raw[1], raw[2], raw[3], raw[4], raw[5]].map(Math.round) : null;
  return { bounds, seconds };
}

export function parseFit(bytes: Uint8Array): FitResult {
  const stream = Stream.fromByteArray(bytes);
  if (!Decoder.isFIT(stream)) return { ok: false, reason: "Keine .fit-Datei." };
  const decoder = new Decoder(stream);
  const { messages, errors } = decoder.read({ convertDateTimesToDates: true, expandComponents: true, mergeHeartRates: true });
  const m = messages as Record<string, Msg[] | undefined>;
  const fileId = m.fileIdMesgs?.[0];
  if (fileId && fileId.type !== "activity") return { ok: false, reason: "Keine Aktivität (z. B. Schlaf- oder Tagesdaten)." };
  const session = m.sessionMesgs?.[0];
  if (!session) return { ok: false, reason: errors.length ? "Datei ist beschädigt." : "Keine Aktivität in der Datei." };
  if ((m.sessionMesgs?.length ?? 0) > 1) return { ok: false, reason: "Multisport-Aktivitäten werden nicht unterstützt." };

  const sport = mapSport(session.sport, session.subSport);
  if (!sport) return { ok: false, reason: SKIP[String(session.sport)] ?? `Sportart „${String(session.sport)}“ wird nicht erfasst.` };
  const start = date(session.startTime) ?? date(fileId?.timeCreated);
  if (!start) return { ok: false, reason: "Startzeit fehlt." };

  let seconds = num(session.totalTimerTime) ?? 0;
  let km = (num(session.totalDistance) ?? 0) / 1000;
  let poolLength: 25 | 50 | null = null;
  let laps: number | null = null;
  const lengths = m.lengthMesgs ?? [];
  if (sport === "swim") {
    const pool = num(session.poolLength);
    poolLength = pool !== null && Math.abs(pool - 25) < 0.5 ? 25 : pool !== null && Math.abs(pool - 50) < 0.5 ? 50 : null;
    const active = lengths.filter((l) => l.lengthType === "active");
    if (active.length) {
      // Pausen am Beckenrand zählen nicht zur Schwimmzeit
      seconds = active.reduce((t, l) => t + (num(l.totalTimerTime) ?? 0), 0);
      if (pool) km = (active.length * pool) / 1000;
      laps = poolLength ? active.length : null;
    }
  }
  if (!(seconds > 0)) return { ok: false, reason: "Die Aktivität hat keine Dauer." };

  const t0 = start.getTime();
  const hr = (m.recordMesgs ?? [])
    .map((r) => ({ t: ((date(r.timestamp)?.getTime() ?? NaN) - t0) / 1000, hr: num(r.heartRate) ?? NaN }))
    .filter((x) => Number.isFinite(x.t) && x.t >= 0 && x.hr > 30 && x.hr < 250)
    .sort((a, b) => a.t - b.t);

  // Strecke je Messpunkt, nur beim Laufen; Rückschritte (GPS) werden geglättet
  let maxM = 0;
  const track = sport !== "run" ? undefined : (m.recordMesgs ?? [])
    .map((r) => ({ t: ((date(r.timestamp)?.getTime() ?? NaN) - t0) / 1000, m: num(r.distance) ?? NaN }))
    .filter((x) => Number.isFinite(x.t) && x.t >= 0 && Number.isFinite(x.m) && x.m >= 0)
    .sort((a, b) => a.t - b.t)
    .map((x) => ({ t: x.t, m: (maxM = Math.max(maxM, x.m)) }));

  const lapList: FitLap[] = sport === "swim" ? [] : (m.lapMesgs ?? []).map((l) => ({
    seconds: num(l.totalTimerTime) ?? 0,
    km: (num(l.totalDistance) ?? 0) / 1000,
    avgHr: num(l.avgHeartRate),
    intensity: typeof l.intensity === "string" ? l.intensity : null,
  }));

  const serial = num(fileId?.serialNumber);
  return {
    ok: true,
    activity: {
      key: `${start.toISOString()}|${serial ?? ""}`,
      date: isoDate(start),
      start: start.toISOString(),
      sport,
      swimStyle: sport === "swim" ? swimStyle(lengths) : null,
      poolLength, laps,
      seconds: Math.round(seconds),
      km: Math.round(km * 1000) / 1000,
      avgHr: num(session.avgHeartRate),
      hr, lapList, track,
      watchZones: watchZones(m),
    },
  };
}

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../db/db";
import { deleteRun, saveRun } from "../db/repo";
import { findItem } from "../db/schedule";
import type { Run, RunPlan, Sport, SwimStyle } from "../db/types";
import { Button, Card, Empty, Field, Header, Input, NumberInput, Segments, Select, toast } from "../components/ui";
import { useMaxHr } from "../components/useMaxHr";
import { compareRuns, describeGuidance, guidance, lastComparable, raisedHint } from "../lib/endurance";
import { clock, fmtInput, fmtMinutes, fmtPace, isoDate, niceDate, num } from "../lib/format";
import { NO_ZONES_HINT, zoneCheck, zoneRange } from "../lib/hrZones";
import { back, navigate } from "../lib/router";
import { checkRun, describeTarget } from "../lib/runTarget";
import { fmtDistance, kmFromLaps, sportLabel, SPORTS, SWIM_STYLES, tempo } from "../lib/sports";

const SPORT_OPTIONS = SPORTS.map((s) => [s.id, s.label] as const);
const STYLE_OPTIONS = SWIM_STYLES.map((s) => [s.id, s.label] as const);

export function RunForm({ id, itemId }: { id?: number; itemId?: string }) {
  const existing = useLiveQuery(async () => (id ? (await db.runs.get(id)) ?? null : null), [id]);
  // Termin aus dem Wochenplan (neu) oder vom gespeicherten Eintrag (bearbeiten)
  const planned = useLiveQuery(async () => {
    const found = itemId ? await findItem(itemId) : undefined;
    const runPlanId = existing?.runPlanId ?? (found?.item.ref.kind === "runPlan" ? found.item.ref.id : undefined);
    const plan = runPlanId ? await db.runPlans.get(runPlanId) : undefined;
    return { date: found?.day.date ?? null, label: found?.item.label ?? null, plan: plan ?? null };
  }, [itemId, existing?.runPlanId]);
  const runs = useLiveQuery(() => db.runs.toArray(), []);
  const plans = useLiveQuery(() => db.runPlans.orderBy("order").toArray(), []);
  const maxHr = useMaxHr();

  const [date, setDate] = useState(isoDate());
  const [sport, setSport] = useState<Sport | null>(null);
  const [chosenPlanId, setChosenPlanId] = useState<number | null>(null);
  const [swimStyle, setSwimStyle] = useState<SwimStyle | null>(null);
  const [byLaps, setByLaps] = useState(false);
  const [poolChoice, setPool] = useState<25 | 50 | null>(null);
  const [laps, setLaps] = useState("");
  const [dist, setDist] = useState(""); // km, beim Schwimmen Meter
  const [h, setH] = useState(""), [m, setM] = useState(""), [s, setS] = useState("");
  const [hr, setHr] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!existing) return;
    setDate(existing.date); setNote(existing.note ?? ""); setSport(existing.sport); setSwimStyle(existing.swimStyle);
    setHr(existing.avgHr !== null ? String(existing.avgHr) : "");
    setDist(existing.sport === "swim" ? String(Math.round(existing.km * 1000)) : fmtInput(existing.km));
    if (existing.laps && existing.poolLength) { setByLaps(true); setLaps(String(existing.laps)); setPool(existing.poolLength); }
    const sec = existing.seconds;
    setH(sec >= 3600 ? String(Math.floor(sec / 3600)) : ""); setM(String(Math.floor((sec % 3600) / 60))); setS(String(sec % 60));
  }, [existing]);
  useEffect(() => { if (!id && planned?.date) setDate(planned.date); }, [id, planned?.date]);

  // Startwerte für neue Einträge: Sportart der Art, sonst der jüngsten Einheit; Stil und Bahnlänge vom letzten Schwimmen
  const latest = (runs ?? []).reduce<Run | null>((a, r) => (!a || r.date > a.date || (r.date === a.date && (r.id ?? 0) > (a.id ?? 0)) ? r : a), null);
  const lastSwim = (runs ?? []).filter((r) => r.sport === "swim").sort((a, b) => b.date.localeCompare(a.date))[0];
  useEffect(() => {
    if (id || sport !== null || planned === undefined || runs === undefined) return;
    setSport(planned.plan?.sport ?? latest?.sport ?? "run");
  }, [id, sport, planned, runs, latest?.sport]);

  if (id && existing === null) return <div><Header title="Eintrag" onBack /><Empty>Diesen Eintrag gibt es nicht mehr.</Empty></div>;
  if ((id && existing === undefined) || !planned || !runs || !plans || sport === null) return null;

  const fixedPlan = planned.plan;
  const plan: RunPlan | null = fixedPlan ?? plans.find((p) => p.id === chosenPlanId && p.sport === sport) ?? null;
  const swim = sport === "swim";
  const style: SwimStyle = swimStyle ?? plan?.swimStyle ?? lastSwim?.swimStyle ?? "freestyle";
  const lastPool = runs.filter((r) => r.sport === "swim" && r.poolLength).sort((a, b) => b.date.localeCompare(a.date))[0]?.poolLength;
  const pool: 25 | 50 = poolChoice ?? lastPool ?? 25;
  const lapsN = Math.round(num(laps));
  const km = swim ? (byLaps ? (lapsN > 0 ? kmFromLaps(lapsN, pool) : 0) : num(dist) / 1000) : num(dist);
  const seconds = (num(h) || 0) * 3600 + (num(m) || 0) * 60 + (num(s) || 0);
  const avgHr = Math.round(num(hr)) || null;
  const t = tempo(sport, km, seconds);

  const cur = { id, date, sport, runPlanId: plan?.id ?? null, swimStyle: swim ? style : null };
  const last = lastComparable(runs, cur);
  const lastWithHr = lastComparable(runs.filter((r) => r.avgHr !== null), cur);
  const orient = !id && plan ? guidance(plan, lastWithHr) : null;
  // Zonen-Grenzen: beim Bearbeiten die gespeicherten, sonst die aktuellen aus dem Profil
  const range = id
    ? existing?.hrZone && existing.hrZoneMin !== null && existing.hrZoneMax !== null ? { zone: existing.hrZone, min: existing.hrZoneMin, max: existing.hrZoneMax } : null
    : plan?.hrZone && maxHr ? zoneRange(maxHr, plan.hrZone) : null;
  const zone = range && avgHr ? zoneCheck(avgHr, range.min, range.max) : null;
  const check = plan && km > 0 && seconds > 0 ? checkRun(plan, km, seconds) : null;
  const diff = last && km > 0 && seconds > 0 ? compareRuns(sport, last, km, seconds, avgHr) : null;
  const raised = !id && plan ? raisedHint(plan, runs.filter((r) => r.runPlanId === plan.id)) : null;
  const title = id ? `${sportLabel(sport)} bearbeiten` : plan?.name ?? planned.label ?? sportLabel(sport);

  const save = async () => {
    if (!(km > 0) || !(seconds > 0)) { toast(swim ? "Trag Strecke und Zeit ein." : "Trag Distanz und Zeit ein."); return; }
    if (avgHr !== null && (avgHr < 40 || avgHr > 230)) { toast("Der Puls passt nicht, trag einen Wert zwischen 40 und 230 ein."); return; }
    const planItemId = existing?.planItemId ?? itemId;
    const runPlanId = existing?.runPlanId ?? plan?.id;
    await saveRun({
      date: date || isoDate(), km, seconds: Math.round(seconds), note: note.trim() || null, sport, avgHr,
      swimStyle: swim ? style : null, poolLength: swim && byLaps ? pool : null, laps: swim && byLaps ? lapsN : null,
      ...(planItemId ? { planItemId } : {}), ...(runPlanId ? { runPlanId } : {}),
    }, id);
    const after = !id && plan ? await db.runPlans.get(plan.id!) : undefined;
    if (after && plan && after.targetValue !== plan.targetValue) {
      toast(`Gespeichert – nächstes Ziel: ${after.targetKind === "duration" ? fmtMinutes(after.targetValue) : fmtDistance(after.sport, after.targetValue)}`);
    } else toast("Gespeichert");
    back("home");
  };
  const remove = async () => {
    if (!id || !confirm("Diesen Eintrag endgültig löschen?")) return;
    await deleteRun(id);
    toast("Gelöscht");
    navigate("history", true);
  };

  const sameArtPlans = plans.filter((p) => p.sport === sport);
  const row = (label: string, value: string, tone: "ok" | "warn" | "soft" = "soft") => (
    <div className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
      <span className="text-soft">{label}</span>
      <span className={`text-right font-medium ${tone === "ok" ? "text-ok" : tone === "warn" ? "text-plate-ink" : "text-soft"}`}>{value}</span>
    </div>
  );

  return (
    <div>
      <Header title={title} onBack />
      {plan && (
        <Card className="mb-4 p-3">
          <span className="block text-xs font-medium text-soft">
            {id ? "Geplant war" : fixedPlan ? (!planned.date || planned.date === isoDate() ? "Heute geplant" : `Geplant am ${niceDate(planned.date)}`) : "Ziel"}
          </span>
          <span className="mt-0.5 block text-lg font-semibold tracking-tight">{describeTarget(plan, maxHr)}</span>
          {raised && <span className="block text-sm text-ok">Gesteigert: {raised}</span>}
          {plan.hrZone && maxHr === null && <span className="mt-1 block text-sm text-soft">{NO_ZONES_HINT}</span>}
          {orient && lastWithHr && <span className="mt-1 block text-sm text-soft">{describeGuidance(sport, orient, lastWithHr)}</span>}
        </Card>
      )}

      <div className="grid gap-4">
        <Segments label="Sportart" value={sport} options={SPORT_OPTIONS} cols={2} disabled={!!fixedPlan}
          onChange={(v) => { setSport(v); setChosenPlanId(null); setDist(""); setByLaps(false); }} />

        {!id && !fixedPlan && sameArtPlans.length > 0 && (
          <Field label="Art (optional)">
            <Select value={chosenPlanId && plan ? String(chosenPlanId) : ""} onChange={(v) => setChosenPlanId(v ? Number(v) : null)}
              options={[["", "Keine"], ...sameArtPlans.map((p) => [String(p.id), p.name] as [string, string])]} />
          </Field>
        )}

        {swim && (
          <>
            <Segments label="Stil" value={style} options={STYLE_OPTIONS} cols={3} onChange={setSwimStyle} />
            <Segments label="Strecke eintragen als" value={byLaps ? "laps" : "m"} options={[["m", "Meter"], ["laps", "Bahnen"]]}
              onChange={(v) => setByLaps(v === "laps")} />
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Datum"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          {!swim && <Field label="Distanz in km"><NumberInput value={dist} onChange={setDist} placeholder={sport === "run" ? "5,0" : "20,0"} className="tnum" /></Field>}
          {swim && !byLaps && <Field label="Strecke in m"><NumberInput decimal={false} value={dist} onChange={setDist} placeholder="1000" className="tnum" /></Field>}
          {swim && byLaps && (
            <Field label="Bahnen" hint={lapsN > 0 ? `= ${fmtDistance("swim", km)}` : undefined}>
              <NumberInput decimal={false} value={laps} onChange={setLaps} placeholder="40" className="tnum" />
            </Field>
          )}
        </div>
        {swim && byLaps && <Segments label="Bahnlänge" value={String(pool) as "25" | "50"} options={[["25", "25 m"], ["50", "50 m"]]} onChange={(v) => setPool(Number(v) as 25 | 50)} />}

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Zeit</legend>
          <div className="grid grid-cols-3 gap-2">
            <NumberInput decimal={false} aria-label="Stunden" placeholder="Std" value={h} onChange={setH} className="tnum" />
            <NumberInput decimal={false} aria-label="Minuten" placeholder="Min" value={m} onChange={setM} className="tnum" />
            <NumberInput decimal={false} aria-label="Sekunden" placeholder="Sek" value={s} onChange={setS} className="tnum" />
          </div>
        </fieldset>

        <Field label="Ø Puls (optional)" hint="Steht in Garmin Connect unter Herzfrequenz.">
          <NumberInput decimal={false} value={hr} onChange={setHr} placeholder="Schläge/min" className="tnum" />
        </Field>
      </div>

      <p className="mt-5 rounded-xl border border-line bg-surface p-4 text-4xl font-semibold tracking-tight text-plate-ink shadow-sm tnum" aria-live="polite">
        {t?.value ?? "–"}<span className="ml-2 text-base font-medium tracking-normal text-soft">{t?.unit ?? (swim ? "/100 m" : sport === "run" ? "/km" : "km/h")}</span>
      </p>

      {(check || zone) && (
        <Card className="mt-3 divide-y divide-line">
          {check && plan && plan.targetKind !== "none" && row(plan.targetKind === "duration" ? "Dauer" : "Distanz", check.reached ? "✓ Ziel geschafft" : "Ziel nicht ganz erreicht", check.reached ? "ok" : "soft")}
          {check?.pace && row(`Pace ${fmtPace(check.paceSec)} /km`, check.pace === "in" ? "✓ im Bereich" : check.pace === "fast" ? "schneller als geplant" : "langsamer als geplant", check.pace === "in" ? "ok" : "warn")}
          {zone && range && row(`Ø ${avgHr} · Zone ${range.zone} (${range.min}–${range.max})`, zone === "in" ? "✓ in der Zone" : zone === "high" ? "zu hoch" : "unter der Zone", zone === "in" ? "ok" : "warn")}
        </Card>
      )}

      {last && diff && (
        <Card className="mt-3 p-3 text-sm">
          <span className="block text-xs font-medium text-soft">Letztes Mal, {niceDate(last.date)}</span>
          <span className="mt-0.5 block tnum">
            {fmtDistance(sport, last.km)} in {clock(last.seconds)}
            {(() => { const lt = tempo(sport, last.km, last.seconds); return lt ? ` · ${lt.value} ${lt.unit}` : ""; })()}
            {last.avgHr !== null ? ` · Ø ${last.avgHr}` : ""}
          </span>
          <span className="mt-1 block text-soft tnum">
            Heute: Tempo {diff.tempo ?? "–"}{diff.hr ? `, Puls ${diff.hr}` : ""}
          </span>
        </Card>
      )}

      <Field label="Notiz" className="mt-5">
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Strecke, Gefühl, Wetter"
          className="w-full rounded-lg border border-line bg-surface p-3 text-ink shadow-sm outline-none placeholder:text-soft/70 focus:border-plate focus:ring-2 focus:ring-plate/30" />
      </Field>
      <div className="mt-6 grid gap-2">
        <Button variant="plate" className="text-base" onClick={save}>Speichern</Button>
        {id && <Button variant="danger" onClick={remove}>Löschen</Button>}
      </div>
    </div>
  );
}

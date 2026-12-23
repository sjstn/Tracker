import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { db } from "../db/db";
import { deleteRun, saveRun } from "../db/repo";
import { findItem } from "../db/schedule";
import type { Run, RunPlan, Sport, SwimStyle } from "../db/types";
import { IntervalList, PauseFields } from "../components/IntervalList";
import { Button, Card, Empty, Field, Header, Input, NumberInput, Segments, Select, toast } from "../components/ui";
import { useZones } from "../components/useZones";
import { compareRuns, describeGuidance, guidance, lastComparable, raisedHint } from "../lib/endurance";
import { clock, fmtInput, fmtMinutes, fmtPace, isoDate, niceDate, num } from "../lib/format";
import { NO_ZONES_HINT, zoneCheck, zoneRange } from "../lib/hrZones";
import { blankRow, completeIntervals, describeIntervals, incompleteRows, isBlankRow, pauseFromRow, pauseToRow, plannedBy, rowsFromIntervals, sumIntervals } from "../lib/intervals";
import { back, navigate } from "../lib/router";
import { clearRunDraft, loadRunDraft, runDraftKey, saveRunDraft } from "../lib/runDraft";
import { checkRun, describeTarget, hasNumericTarget } from "../lib/runTarget";
import { fmtDistance, kmFromLaps, sportLabel, SPORTS, SWIM_STYLES, tempo } from "../lib/sports";

const SPORT_OPTIONS = SPORTS.map((s) => [s.id, s.label] as const);
const STYLE_OPTIONS = SWIM_STYLES.map((s) => [s.id, s.label] as const);

/** `planId`: Ausdauer-Art vorausgewählt, ohne Termin. */
export function RunForm({ id, itemId, planId }: { id?: number; itemId?: string; planId?: number }) {
  const draftKey = runDraftKey(itemId, planId);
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
  const zones = useZones();

  // Zwischenstand eines angefangenen Intervall-Eintrags
  const [draft, setDraft] = useState(() => (id ? null : loadRunDraft(draftKey, isoDate())));
  const [date, setDate] = useState(draft?.date ?? isoDate());
  const [sport, setSport] = useState<Sport | null>(draft?.sport ?? null);
  const [chosenPlanId, setChosenPlanId] = useState<number | null>(draft?.planId ?? null);
  const [swimStyle, setSwimStyle] = useState<SwimStyle | null>(draft?.swimStyle ?? null);
  const [mode, setMode] = useState<"single" | "intervals">(draft ? "intervals" : "single");
  const [rows, setRows] = useState(draft?.rows ?? [blankRow()]);
  const [pause, setPause] = useState(draft?.pause ?? { min: "", sec: "" });
  const [touched, setTouched] = useState(!!draft);
  const [prefill, setPrefill] = useState([blankRow()]); // zuletzt aus einem Plan übernommene Einheiten
  const [byLaps, setByLaps] = useState(false);
  const [poolChoice, setPool] = useState<25 | 50 | null>(null);
  const [laps, setLaps] = useState("");
  const [dist, setDist] = useState(""); // km, beim Schwimmen Meter
  const [h, setH] = useState(""), [m, setM] = useState(""), [s, setS] = useState("");
  const [hr, setHr] = useState(draft?.hr ?? "");
  const [note, setNote] = useState(draft?.note ?? "");

  useEffect(() => {
    if (!existing) return;
    setDate(existing.date); setNote(existing.note ?? ""); setSport(existing.sport); setSwimStyle(existing.swimStyle);
    setHr(existing.avgHr !== null ? String(existing.avgHr) : "");
    setDist(existing.sport === "swim" ? String(Math.round(existing.km * 1000)) : fmtInput(existing.km));
    if (existing.laps && existing.poolLength) { setByLaps(true); setLaps(String(existing.laps)); setPool(existing.poolLength); }
    if (existing.intervals) { setMode("intervals"); setRows(rowsFromIntervals(existing.sport, existing.intervals)); setPause(pauseToRow(existing.pauseSeconds ?? null)); }
    const sec = existing.seconds;
    setH(sec >= 3600 ? String(Math.floor(sec / 3600)) : ""); setM(String(Math.floor((sec % 3600) / 60))); setS(String(sec % 60));
  }, [existing]);
  useEffect(() => { if (!id && planned?.date && (!draft || draft.date === draft.plannedDate)) setDate(planned.date); }, [id, draft, planned?.date]);
  useEffect(() => {
    if (id || !touched || sport === null) return;
    if (mode === "intervals") saveRunDraft(draftKey, { date, plannedDate: planned?.date ?? null, sport, planId: chosenPlanId, swimStyle, rows, pause, hr, note }, isoDate());
    else clearRunDraft(draftKey);
  }, [id, draftKey, touched, mode, date, planned?.date, sport, chosenPlanId, swimStyle, rows, pause, hr, note]);

  const applyPlan = (p: RunPlan | null) => {
    if (p?.targetKind === "intervals" && p.intervals) {
      const list = rowsFromIntervals(p.sport, p.intervals);
      setMode("intervals"); setRows(list); setPrefill(list); setPause(pauseToRow(p.pauseSeconds ?? null));
    } else { setMode("single"); setRows([blankRow()]); setPrefill([blankRow()]); setPause({ min: "", sec: "" }); }
    if (p) setSport(p.sport);
  };
  // Die Art hat inzwischen eine andere Sportart: Der Zwischenstand passt nicht mehr
  useEffect(() => {
    const preset = planned?.plan ?? (draft?.planId === planId ? plans?.find((p) => p.id === planId) : undefined);
    if (!draft || !preset || preset.sport === draft.sport) return;
    clearRunDraft(draftKey); setDraft(null); setTouched(false); setSwimStyle(null); applyPlan(preset);
  }, [draft, planned?.plan, plans, planId, draftKey]);

  // Startwerte für neue Einträge: Sportart der Art, sonst der jüngsten Einheit; Stil und Bahnlänge vom letzten Schwimmen
  const latest = (runs ?? []).reduce<Run | null>((a, r) => (!a || r.date > a.date || (r.date === a.date && (r.id ?? 0) > (a.id ?? 0)) ? r : a), null);
  const lastSwim = (runs ?? []).filter((r) => r.sport === "swim").sort((a, b) => b.date.localeCompare(a.date))[0];
  useEffect(() => {
    if (id || sport !== null || planned === undefined || runs === undefined || plans === undefined) return;
    const preset = planned.plan ?? plans.find((p) => p.id === planId) ?? null;
    setSport(preset?.sport ?? latest?.sport ?? "run");
    if (preset) applyPlan(preset);
    if (!planned.plan && preset) setChosenPlanId(preset.id!);
  }, [id, sport, planned, runs, plans, planId, latest?.sport]);

  if (id && existing === null) return <div><Header title="Eintrag" onBack /><Empty>Diesen Eintrag gibt es nicht mehr.</Empty></div>;
  if ((id && existing === undefined) || !planned || !runs || !plans || sport === null) return null;

  const fixedPlan = planned.plan;
  const plan: RunPlan | null = fixedPlan ?? plans.find((p) => p.id === chosenPlanId && p.sport === sport) ?? null;
  const swim = sport === "swim";
  const style: SwimStyle = swimStyle ?? plan?.swimStyle ?? lastSwim?.swimStyle ?? "freestyle";
  const lastPool = runs.filter((r) => r.sport === "swim" && r.poolLength).sort((a, b) => b.date.localeCompare(a.date))[0]?.poolLength;
  const pool: 25 | 50 = poolChoice ?? lastPool ?? 25;
  const lapsN = Math.round(num(laps));
  const byIntervals = mode === "intervals";
  const done = byIntervals ? completeIntervals(sport, rows) : [];
  const total = sumIntervals(done);
  const km = byIntervals ? total.km : swim ? (byLaps ? (lapsN > 0 ? kmFromLaps(lapsN, pool) : 0) : num(dist) / 1000) : num(dist);
  const seconds = byIntervals ? total.seconds : (num(h) || 0) * 3600 + (num(m) || 0) * 60 + (num(s) || 0);
  const avgHr = Math.round(num(hr)) || null;
  const t = tempo(sport, km, seconds);

  const cur = { id, date, sport, runPlanId: plan?.id ?? null, swimStyle: swim ? style : null, intervals: byIntervals };
  const last = lastComparable(runs, cur);
  const lastWithHr = lastComparable(runs.filter((r) => r.avgHr !== null), cur);
  const orient = !id && plan && !byIntervals ? guidance(plan, lastWithHr) : null;
  // Zonen-Grenzen: beim Bearbeiten die gespeicherten, sonst die aktuellen aus dem Profil
  const range = id
    ? existing?.hrZone && existing.hrZoneMin !== null && existing.hrZoneMax !== null ? { zone: existing.hrZone, min: existing.hrZoneMin, max: existing.hrZoneMax } : null
    : plan?.hrZone && zones ? zoneRange(zones, plan.hrZone) : null;
  const zone = range && avgHr ? zoneCheck(avgHr, range.min, range.max) : null;
  const check = plan && km > 0 && seconds > 0 ? checkRun(plan, km, seconds) : null;
  const diff = last && km > 0 && seconds > 0 ? compareRuns(sport, last, km, seconds, avgHr) : null;
  const raised = !id && plan ? raisedHint(plan, runs.filter((r) => r.runPlanId === plan.id)) : null;
  const title = id ? `${sportLabel(sport)} bearbeiten` : plan?.name ?? planned.label ?? sportLabel(sport);

  const plannedCount = plan?.targetKind === "intervals" ? plan.intervals?.length ?? 0 : 0;

  const save = async () => {
    if (byIntervals) {
      if (!done.length) { toast("Trag mindestens eine Einheit mit Distanz und Zeit ein."); return; }
      const open = incompleteRows(sport, rows);
      if (open && !confirm(`${open === 1 ? "Eine Einheit ist" : `${open} Einheiten sind`} nicht vollständig (Distanz und Zeit) und ${open === 1 ? "wird" : "werden"} weggelassen. Trotzdem speichern?`)) return;
    }
    if (!(km > 0) || !(seconds > 0)) { toast(swim ? "Trag Strecke und Zeit ein." : "Trag Distanz und Zeit ein."); return; }
    if (avgHr !== null && (avgHr < 40 || avgHr > 230)) { toast("Der Puls passt nicht, trag einen Wert zwischen 40 und 230 ein."); return; }
    const planItemId = existing?.planItemId ?? itemId;
    const runPlanId = existing?.runPlanId ?? plan?.id;
    await saveRun({
      date: date || isoDate(), km, seconds: Math.round(seconds), note: note.trim() || null, sport, avgHr,
      swimStyle: swim ? style : null, poolLength: swim && byLaps && !byIntervals ? pool : null, laps: swim && byLaps && !byIntervals ? lapsN : null,
      intervals: byIntervals ? done : null, pauseSeconds: byIntervals ? pauseFromRow(pause) : null,
      ...(planItemId ? { planItemId } : {}), ...(runPlanId ? { runPlanId } : {}),
    }, id);
    if (!id) clearRunDraft(draftKey);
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
    back("history");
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
      <Header title={title} onBack action={!id ? <button type="button" onClick={() => navigate("import")} className="min-h-11 px-3 text-sm font-semibold text-plate-ink">Garmin-Datei</button> : undefined} />
      {plan && (
        <Card className="mb-4 p-3">
          <span className="block text-xs font-medium text-soft">
            {id ? "Geplant war" : fixedPlan ? (!planned.date || planned.date === isoDate() ? "Heute geplant" : `Geplant am ${niceDate(planned.date)}`) : "Ziel"}
          </span>
          <span className="mt-0.5 block text-lg font-semibold tracking-tight">{describeTarget(plan, zones)}</span>
          {raised && <span className="block text-sm text-ok">Gesteigert: {raised}</span>}
          {plan.hrZone && zones === null && <span className="mt-1 block text-sm text-soft">{NO_ZONES_HINT}</span>}
          {orient && lastWithHr && <span className="mt-1 block text-sm text-soft">{describeGuidance(sport, orient, lastWithHr)}</span>}
        </Card>
      )}

      {draft && (
        <p className="mb-4 flex items-center justify-between gap-3 text-sm text-soft">
          Dein Zwischenstand ist noch da.
          <button type="button" className="min-h-9 font-semibold text-plate-ink" onClick={() => {
            if (!confirm("Zwischenstand verwerfen und neu anfangen?")) return;
            clearRunDraft(draftKey); setDraft(null); setTouched(false); setHr(""); setNote(""); setSwimStyle(null);
            setDist(""); setByLaps(false); setLaps(""); setH(""); setM(""); setS(""); setDate(planned.date ?? isoDate());
            // Über „Eintragen“ bei einer Art geöffnet: wieder mit dieser Art beginnen
            const preset = plans.find((p) => p.id === planId);
            if (preset) setChosenPlanId(preset.id!);
            applyPlan(preset ?? plan);
          }}>Neu anfangen</button>
        </p>
      )}

      <div className="grid gap-4">
        <Segments label="Sportart" value={sport} options={SPORT_OPTIONS} cols={2} disabled={!!fixedPlan}
          onChange={(v) => { setSport(v); setChosenPlanId(null); setDist(""); setByLaps(false); setRows(rows.map((r) => ({ ...r, dist: "" }))); }} />

        {!id && !fixedPlan && sameArtPlans.length > 0 && (
          <Field label="Art (optional)">
            <Select value={chosenPlanId && plan ? String(chosenPlanId) : ""} onChange={(v) => {
              setChosenPlanId(v ? Number(v) : null);
              const next = plans.find((p) => p.id === Number(v)) ?? null;
              // Nur vorbelegen, solange nichts Eigenes eingetragen ist
              const untouched = !dist && !h && !m && !s && !laps && (rows.every(isBlankRow) || JSON.stringify(rows) === JSON.stringify(prefill));
              if (untouched && (next?.targetKind === "intervals" || plannedCount > 0)) applyPlan(next);
            }}
              options={[["", "Keine"], ...sameArtPlans.map((p) => [String(p.id), p.name] as [string, string])]} />
          </Field>
        )}

        {swim && (
          <>
            <Segments label="Stil" value={style} options={STYLE_OPTIONS} cols={3} onChange={setSwimStyle} />
            {!byIntervals && <Segments label="Strecke eintragen als" value={byLaps ? "laps" : "m"} options={[["m", "Meter"], ["laps", "Bahnen"]]}
              onChange={(v) => setByLaps(v === "laps")} />}
          </>
        )}

        <Segments label="Ablauf" value={mode} options={[["single", "Am Stück"], ["intervals", "Intervalle"]]} onChange={(v) => { setMode(v); setTouched(true); }} />

        <div className={`grid gap-3 ${byIntervals ? "" : "grid-cols-2"}`}>
          <Field label="Datum"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          {!byIntervals && !swim && <Field label="Distanz in km"><NumberInput value={dist} onChange={setDist} placeholder={sport === "run" ? "5,0" : "20,0"} className="tnum" /></Field>}
          {!byIntervals && swim && !byLaps && <Field label="Strecke in m"><NumberInput decimal={false} value={dist} onChange={setDist} placeholder="1000" className="tnum" /></Field>}
          {!byIntervals && swim && byLaps && (
            <Field label="Bahnen" hint={lapsN > 0 ? `= ${fmtDistance("swim", km)}` : undefined}>
              <NumberInput decimal={false} value={laps} onChange={setLaps} placeholder="40" className="tnum" />
            </Field>
          )}
        </div>
        {!byIntervals && swim && byLaps && <Segments label="Bahnlänge" value={String(pool) as "25" | "50"} options={[["25", "25 m"], ["50", "50 m"]]} onChange={(v) => setPool(Number(v) as 25 | 50)} />}

        {byIntervals && (
          <>
            <div>
              <span className="mb-1.5 block text-sm font-medium">Einheiten</span>
              <IntervalList sport={sport} rows={rows} addBy={plannedCount ? plannedBy(plan!.intervals!) : "distance"} onChange={(r) => { setRows(r); setTouched(true); }} />
            </div>
            <PauseFields value={pause} onChange={(p) => { setPause(p); setTouched(true); }} />
          </>
        )}
        {!byIntervals && <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Zeit</legend>
          <div className="grid grid-cols-3 gap-2">
            <NumberInput decimal={false} aria-label="Stunden" placeholder="Std" value={h} onChange={setH} className="tnum" />
            <NumberInput decimal={false} aria-label="Minuten" placeholder="Min" value={m} onChange={setM} className="tnum" />
            <NumberInput decimal={false} aria-label="Sekunden" placeholder="Sek" value={s} onChange={setS} className="tnum" />
          </div>
        </fieldset>}

        <Field label="Ø Puls (optional)" hint="Steht in Garmin Connect unter Herzfrequenz.">
          <NumberInput decimal={false} value={hr} onChange={(v) => { setHr(v); setTouched(true); }} placeholder="Schläge/min" className="tnum" />
        </Field>
      </div>

      <p className="mt-5 rounded-xl border border-line bg-surface p-4 text-4xl font-semibold tracking-tight text-plate-ink shadow-sm tnum" aria-live="polite">
        {t?.value ?? "–"}<span className="ml-2 text-base font-medium tracking-normal text-soft">{t?.unit ?? (swim ? "/100 m" : sport === "run" ? "/km" : "km/h")}</span>
        {byIntervals && done.length > 0 && <span className="mt-1 block text-sm font-medium tracking-normal text-soft">Gesamt {fmtDistance(sport, km)} in {clock(seconds)}, ohne Pausen</span>}
      </p>

      {(check || zone || (byIntervals && plannedCount > 0)) && (
        <Card className="mt-3 divide-y divide-line">
          {byIntervals && plannedCount > 0 && row("Einheiten", `${done.length >= plannedCount ? "✓ " : ""}${done.length} von ${plannedCount}`, done.length >= plannedCount ? "ok" : "soft")}
          {check && plan && hasNumericTarget(plan.targetKind) && row(plan.targetKind === "duration" ? "Dauer" : "Distanz", check.reached ? "✓ Ziel geschafft" : "Ziel nicht ganz erreicht", check.reached ? "ok" : "soft")}
          {check?.pace && row(`Pace ${fmtPace(check.paceSec)} /km`, check.pace === "in" ? "✓ im Bereich" : check.pace === "fast" ? "schneller als geplant" : "langsamer als geplant", check.pace === "in" ? "ok" : "warn")}
          {zone && range && row(`Ø ${avgHr} · Zone ${range.zone} (${range.min}–${range.max})`, zone === "in" ? "✓ in der Zone" : zone === "high" ? "zu hoch" : "unter der Zone", zone === "in" ? "ok" : "warn")}
        </Card>
      )}

      {last && diff && (
        <Card className="mt-3 p-3 text-sm">
          <span className="block text-xs font-medium text-soft">Letztes Mal, {niceDate(last.date)}</span>
          <span className="mt-0.5 block tnum">
            {last.intervals ? describeIntervals(sport, last.intervals, last.pauseSeconds ?? null) : `${fmtDistance(sport, last.km)} in ${clock(last.seconds)}`}
            {(() => { const lt = tempo(sport, last.km, last.seconds); return lt ? ` · ${lt.value} ${lt.unit}` : ""; })()}
            {last.avgHr !== null ? ` · Ø ${last.avgHr}` : ""}
          </span>
          <span className="mt-1 block text-soft tnum">
            Heute: Tempo {diff.tempo ?? "–"}{diff.hr ? `, Puls ${diff.hr}` : ""}
          </span>
        </Card>
      )}

      <Field label="Notiz" className="mt-5">
        <textarea value={note} onChange={(e) => { setNote(e.target.value); setTouched(true); }} rows={3} placeholder="Strecke, Gefühl, Wetter"
          className="w-full rounded-lg border border-line bg-surface p-3 text-ink shadow-sm outline-none placeholder:text-soft/70 focus:border-plate focus:ring-2 focus:ring-plate/30" />
      </Field>
      <div className="mt-6 grid gap-2">
        <Button variant="plate" className="text-base" onClick={save}>Speichern</Button>
        {id && <Button variant="danger" onClick={remove}>Löschen</Button>}
      </div>
    </div>
  );
}

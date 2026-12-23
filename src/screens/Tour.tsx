import { useLiveQuery } from "dexie-react-hooks";
import { useRef, useState, type ReactNode } from "react";
import { getSettings } from "../db/db";
import { markTourSeen } from "../db/setup";
import { tourCardIds, type TourCardId } from "../lib/onboarding";
import { Button } from "../components/ui";
import { Marker } from "../components/plan/Marker";
import { back, navigate } from "../lib/router";

/** Kurze Einführung nach dem Assistenten; unter „Ich“ erneut abrufbar. */
export function Tour({ from }: { from?: string }) {
  const focus = useLiveQuery(() => getSettings().then((s) => s.focus), []);
  const [i, setI] = useState(0);
  const touch = useRef<number | null>(null);
  if (!focus) return null;
  const CARDS = tourCardIds(focus).map((id) => CARD[id]);
  const card = CARDS[i];
  const last = i === CARDS.length - 1;

  const finish = async () => {
    try { await markTourSeen(); } catch { /* nicht schlimm, dann kommt sie eben noch einmal */ }
    if (from === "profile") back("profile");
    else navigate("home", true);
  };
  const go = (n: number) => setI(Math.max(0, Math.min(CARDS.length - 1, n)));

  return (
    <div className="flex h-full flex-col pt-4"
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touch.current === null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
      }}>
      <div className="flex min-h-11 items-center justify-between">
        <span className="text-xs text-soft tnum">{i + 1}/{CARDS.length}</span>
        {!last && <button type="button" onClick={finish} className="min-h-11 px-2 text-sm font-semibold text-soft">Überspringen</button>}
      </div>

      <div className="flex flex-1 flex-col justify-center" aria-live="polite">
        <div aria-hidden className="rounded-2xl border border-line bg-surface-2 p-4">{card.sketch}</div>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">{card.title}</h1>
        <p className="mt-2 text-sm text-soft">{card.text}</p>
      </div>

      <div className="flex justify-center gap-1.5 py-4" role="tablist" aria-label="Seiten der Einführung">
        {CARDS.map((c, k) => (
          <button key={c.title} type="button" role="tab" aria-selected={k === i} aria-label={c.title} onClick={() => go(k)}
            className={`h-2 rounded-full transition-all ${k === i ? "w-5 bg-plate" : "w-2 bg-line"}`} />
        ))}
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-2" style={{ paddingBottom: "calc(var(--safe-bottom) + 0.75rem)" }}>
        <Button disabled={i === 0} onClick={() => go(i - 1)} aria-label="Zurück">‹</Button>
        <Button variant="plate" onClick={last ? finish : () => go(i + 1)}>{last ? "Los geht's" : "Weiter"}</Button>
      </div>
    </div>
  );
}

const CARD: Record<TourCardId, { title: string; text: string; sketch: ReactNode }> = {
  plan: {
    title: "Plan anlegen",
    text: "Unter „Pläne“ → „Trainings“ tippst du auf „+ Neu“ und gibst deinem Krafttraining einen Namen, z. B. Push oder Ganzkörper A.",
    sketch: (
      <>
        <Mock className="flex items-center justify-between px-3 py-2.5">
          <span><b className="block text-sm">Push</b><span className="text-xs text-soft">0 Übungen</span></span>
          <Pill>Start</Pill>
        </Mock>
        <div className="mt-3 flex gap-2">
          <Mock className="flex-1 px-3 py-2.5 text-sm">Pull<Caret /></Mock>
          <Pill big>Anlegen</Pill>
        </div>
      </>
    ),
  },
  exercises: {
    title: "Übungen hinzufügen",
    text: "Im Plan auf „Übung hinzufügen“ tippen. Such in der Liste oder tipp einen neuen Namen ein und leg die Übung selbst an.",
    sketch: (
      <>
        <Mock className="px-3 py-2.5 text-sm">Bank<Caret /></Mock>
        <Mock className="mt-2 divide-y divide-line">
          {[["Bankdrücken (Langhantel)", "✓"], ["Bankdrücken (Kurzhantel)", "+"]].map(([n, m]) => (
            <div key={n} className="flex items-center justify-between px-3 py-2 text-sm font-medium">
              {n}<span className={m === "✓" ? "font-semibold text-plate-ink" : "text-soft"}>{m}</span>
            </div>
          ))}
        </Mock>
      </>
    ),
  },
  order: {
    title: "Reihenfolge ändern",
    text: "Halte eine Übung am Griff ⠿ und zieh sie an ihren Platz. Tippst du auf die Übung, stellst du Sätze und Wiederholungen ein.",
    sketch: (
      <div className="grid gap-2">
        <ExerciseMock name="Bankdrücken" />
        <ExerciseMock name="Schulterdrücken" lifted />
        <ExerciseMock name="Dips" faded />
      </div>
    ),
  },
  endurance: {
    title: "Ausdauer-Art anlegen",
    text: "Unter „Pläne“ → „Trainings“ legst du mit „+ Neu“ z. B. „Rad Zone 2“ an: Sportart, Ziel als Dauer oder Distanz, Pulszone und wie das Ziel steigen soll.",
    sketch: (
      <Mock className="divide-y divide-line">
        {[["Zone 2", "Laufen", "45 min · Zone 2: 114–133"], ["Rad Zone 2", "Rad indoor", "50 min · Zone 2: 114–133"]].map(([n, s, t]) => (
          <div key={n} className="flex items-center gap-2 px-3 py-2">
            <Marker kind="runPlan" />
            <span className="flex-1"><b className="block text-sm">{n} <span className="font-normal text-soft">· {s}</span></b><span className="text-xs text-soft">{t}</span></span>
          </div>
        ))}
      </Mock>
    ),
  },
  log: {
    title: "Eintragen nach dem Training",
    text: "Distanz, Zeit und Ø-Puls von deiner Uhr eintragen. Die App rechnet das Tempo aus und vergleicht mit dem letzten Mal.",
    sketch: (
      <>
        <div className="grid grid-cols-3 gap-2">
          {[["Distanz", "18,2 km"], ["Zeit", "45:00"], ["Ø Puls", "128"]].map(([l, v]) => (
            <Mock key={l} className="px-2 py-1.5"><span className="block text-[10px] text-soft">{l}</span><b className="text-sm tnum">{v}</b></Mock>
          ))}
        </div>
        <Mock className="mt-2 px-3 py-2 text-sm"><b className="text-lg text-plate-ink tnum">24,3</b> <span className="text-soft">km/h</span>
          <span className="block text-xs text-soft">Letztes Mal: +0,8 km/h, Puls −6 Schläge</span></Mock>
      </>
    ),
  },
  zones: {
    title: "Pulszonen und Steigerung",
    text: "Trag unter „Ich“ deine Max-HF ein. Bleibst du in der Zone und schaffst das Ziel, steigt es beim nächsten Mal, höchstens einmal pro Woche.",
    sketch: (
      <>
        <div className="grid grid-cols-5 gap-1 text-center">
          {[[1, "95–114"], [2, "114–133"], [3, "133–152"], [4, "152–171"], [5, "171–190"]].map(([z, r]) => (
            <span key={z} className={`rounded-md py-1.5 ${z === 2 ? "bg-tint text-plate-ink" : "bg-surface"}`}>
              <span className="block text-[10px] font-semibold">Zone {z}</span><span className="block text-[10px] tnum">{r}</span>
            </span>
          ))}
        </div>
        <Mock className="mt-2 px-3 py-2 text-sm">50 min · Zone 2 <span className="block text-xs text-ok">Gesteigert: letztes Mal 45 min geschafft</span></Mock>
      </>
    ),
  },
  week: {
    title: "Deine Woche",
    text: "Unter „Pläne“ legst du fest, an welchem Tag was dran ist. Auf der Startseite verschiebst du mit „Heute Pause“ oder „Woche ändern“, die App plant den Rest mit.",
    sketch: (
      <>
        <Mock className="grid grid-cols-7 gap-1 p-2 text-center">
          {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d, k) => (
            <span key={d} className={`flex flex-col items-center gap-1 rounded-md py-1.5 ${k === 1 ? "bg-tint ring-1 ring-plate/30" : ""}`}>
              <span className={`text-xs ${k === 1 ? "font-semibold text-plate-ink" : "text-soft"}`}>{d}</span>
              {[0, 2, 4].includes(k) && <Marker kind="routine" status={k === 0 ? "done" : "planned"} />}
              {[1, 5].includes(k) && <Marker kind="runPlan" status="planned" />}
            </span>
          ))}
        </Mock>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {["Heute Pause", "Was anderes", "Woche ändern"].map((l) => <Pill key={l}>{l}</Pill>)}
        </div>
      </>
    ),
  },
};

function Mock({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-xl border border-line bg-surface shadow-sm ${className}`}>{children}</div>;
}
function Pill({ children, big }: { children: ReactNode; big?: boolean }) {
  return <span className={`flex min-h-9 items-center justify-center rounded-lg text-xs font-semibold ${big ? "bg-plate px-4 text-white" : "border border-line bg-surface px-2"}`}>{children}</span>;
}
function Caret() {
  return <span className="ml-px inline-block h-4 w-px translate-y-0.5 bg-plate" />;
}
function ExerciseMock({ name, lifted, faded }: { name: string; lifted?: boolean; faded?: boolean }) {
  return (
    <div className={`flex items-center rounded-xl border bg-surface ${lifted ? "translate-x-2 -rotate-1 border-plate/40 shadow-lg" : "border-line shadow-sm"} ${faded ? "opacity-60" : ""}`}>
      <span className={`flex h-11 w-9 items-center justify-center ${lifted ? "text-plate-ink" : "text-soft"}`}>⠿</span>
      <span className="flex-1 text-sm font-semibold">{name}</span>
      {lifted && <span className="pr-3 text-sm text-plate-ink">↕</span>}
    </div>
  );
}

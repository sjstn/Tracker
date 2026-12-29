import { useCoach } from "../db/coach";
import { Bar, HintList, summaryLine } from "../components/coach/CoachParts";
import { Card, Empty, Header, Section } from "../components/ui";
import { COACH_GROUPS, easyPercent, setRange, type WeekInput } from "../lib/coach";
import { addDays } from "../lib/days";
import { navigate } from "../lib/router";
import { SPORTS } from "../lib/sports";
import { useToday } from "../lib/useToday";
import { mondayOf, weekLabel } from "../lib/weeks";

const mins = (sec: number) => Math.round(sec / 60);

/** Wochenbilanz (`#/coach`, `?week=Montag`) bzw. Plan-Check der Musterwoche (`?plan=1`). */
export function Coach({ week, plan }: { week?: string; plan?: boolean }) {
  const today = useToday();
  const current = mondayOf(today);
  const monday = week && /^\d{4}-\d{2}-\d{2}$/.test(week) && mondayOf(week) <= current ? mondayOf(week) : current;
  const mode = plan ? "plan" : "week";
  const view = useCoach(mode, monday, today);
  if (!view) return null;
  const { input, targets: t, hints, hidden } = view;
  const all = { a: input.actual, p: input.planned };
  const easy = easyPercent({ ...all.a, easySec: all.a.easySec + all.p.easySec, hardSec: all.a.hardSec + all.p.hardSec });
  const go = (m: string) => navigate(m === current ? "coach" : `coach?week=${m}`, true);

  const title = plan ? "Musterwoche im Check" : "Wochenbilanz";
  return (
    <div>
      <Header title={title} onBack />
      {!plan && (
        <div className="mb-2 flex items-center gap-2">
          <h2 className="flex-1 text-base font-semibold">{weekLabel(monday, today)}</h2>
          <button type="button" aria-label="Vorherige Woche" onClick={() => go(addDays(monday, -7))}
            className="h-10 w-10 rounded-lg text-2xl text-soft hover:bg-surface-2">‹</button>
          <button type="button" aria-label="Nächste Woche" disabled={monday >= current} onClick={() => go(addDays(monday, 7))}
            className="h-10 w-10 rounded-lg text-2xl text-soft hover:bg-surface-2 disabled:opacity-25">›</button>
        </div>
      )}
      <p className="text-sm text-soft">
        {plan ? "So sähe eine Woche aus, in der du alles aus der Musterwoche machst. " : ""}{summaryLine(input, t)}
      </p>
      {!view.settings.coachEnabled && <p className="mt-2 text-sm text-soft">Der Coach ist ausgeschaltet. Unter „Ich“ → „Coach“ schaltest du ihn wieder ein.</p>}

      <Section title="Hinweise">
        {hints.length ? <HintList hints={hints} mode={mode} monday={monday} /> : <Empty>Alles im Rahmen.</Empty>}
        {hidden > 0 && <p className="mt-2 text-xs text-soft">{hidden} ausgeblendet. Unter „Ich“ → „Coach“ holst du sie zurück.</p>}
      </Section>

      <Section title="Ausdauer">
        <Card className="divide-y divide-line px-4 py-1">
          <Bar label="Minuten" actual={mins(all.a.enduranceSec)} planned={mins(all.p.enduranceSec)} lo={t.enduranceMin} hi={null} unit=" min" />
          <LoadRow input={input} />
          <div className="py-2">
            <div className="flex items-baseline gap-2 text-sm">
              <span className="flex-1 font-medium">Locker (Zone 1–2)</span>
              <span className="tnum">{easy === null ? <span className="text-soft">noch nichts mit Puls</span> : <><b className="font-semibold">{easy} %</b><span className="text-soft"> / mind. {t.easyShare} %</span></>}</span>
            </div>
            <IntensityBar easy={all.a.easySec + all.p.easySec} hard={all.a.hardSec + all.p.hardSec} unknown={all.a.unknownSec + all.p.unknownSec} />
            {all.a.unknownSec + all.p.unknownSec > 0 && (
              <p className="mt-1 text-xs text-soft">{mins(all.a.unknownSec + all.p.unknownSec)} min ohne Puls oder Zone, nicht mitgezählt.</p>
            )}
          </div>
          <SportMix bySport={addSport(all.a.bySport, all.p.bySport)} noDuration={all.p.noDuration} />
        </Card>
      </Section>

      <Section title="Kraft">
        <Card className="divide-y divide-line px-4 py-1">
          <Bar label="Einheiten" actual={all.a.strength} planned={all.p.strength} lo={t.strengthMin} hi={t.strengthMax} unit="×" />
          {COACH_GROUPS.map((g) => {
            const [lo, hi] = setRange(t, g);
            return <Bar key={g} label={`${g}, Arbeitssätze`} actual={all.a.sets[g]} planned={all.p.sets[g]} lo={lo} hi={hi} />;
          })}
        </Card>
      </Section>

      <Section title="Ruhetage">
        <Card className="p-4 text-sm">
          <b className="font-semibold">{input.restDays}</b> {input.restDays === 1 ? "Ruhetag" : "Ruhetage"}
          {input.mode === "week" && input.planned.strength + input.planned.enduranceSec > 0 ? ", wenn du alles Geplante machst" : ""}
          <span className="text-soft"> · Richtwert mindestens {t.restDaysMin}</span>
        </Card>
      </Section>

      <p className="mt-6 text-xs text-soft">
        Richtwerte für deinen Fokus, änderbar unter „Ich“ → „Coach“. Eine Ausdauer-Einheit zählt ganz für die Zone ihres Durchschnittspulses.
      </p>
    </div>
  );
}

const addSport = (a: Record<string, number | undefined>, b: Record<string, number | undefined>) => {
  const out: Record<string, number> = {};
  for (const src of [a, b]) for (const [k, v] of Object.entries(src)) out[k] = (out[k] ?? 0) + (v ?? 0);
  return out;
};

function IntensityBar({ easy, hard, unknown }: { easy: number; hard: number; unknown: number }) {
  const total = easy + hard + unknown;
  if (!total) return <div className="mt-1.5 h-2.5 rounded-full bg-surface-2" aria-hidden />;
  const pct = (v: number) => `${(v / total) * 100}%`;
  return (
    <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
      <div className="bg-ok" style={{ width: pct(easy) }} />
      <div className="bg-danger" style={{ width: pct(hard) }} />
    </div>
  );
}

function SportMix({ bySport, noDuration }: { bySport: Record<string, number>; noDuration: number }) {
  const rows = SPORTS.filter((s) => bySport[s.id]);
  return (
    <div className="py-2 text-sm">
      <span className="font-medium">Sportmix</span>
      {rows.length ? (
        <ul className="mt-1 grid gap-0.5">
          {rows.map((s) => <li key={s.id} className="flex"><span className="flex-1 text-soft">{s.label}</span><span className="tnum">{mins(bySport[s.id])} min</span></li>)}
        </ul>
      ) : <p className="mt-1 text-soft">Noch keine Ausdauer.</p>}
      {noDuration > 0 && <p className="mt-1 text-xs text-soft">{noDuration} geplante {noDuration === 1 ? "Einheit" : "Einheiten"} ohne bekannte Dauer.</p>}
    </div>
  );
}

/** Belastung: Minuten × Pulszone. Im Wochen-Check gegen den Schnitt der 4 Wochen davor. */
function LoadRow({ input }: { input: WeekInput }) {
  const plan = input.mode === "plan";
  const value = plan ? input.planned.load : input.actual.load;
  const weeks = input.history.filter((h) => h.enduranceSec > 0);
  const raw = weeks.length >= 2 ? input.history.reduce((t, h) => t + h.load, 0) / input.history.length : null;
  const avg = raw !== null ? Math.round(raw) : null;
  // Wie im Hinweis: gegen den ungerundeten Schnitt
  const change = raw ? Math.round(((value - raw) / raw) * 100) : null;
  return (
    <div className="py-2">
      <div className="flex items-baseline gap-2 text-sm">
        <span className="flex-1 font-medium">Belastung</span>
        <span className="tnum">
          <b className="font-semibold">{value}</b>
          {avg !== null && <span className="text-soft"> / Ø {avg}{change !== null && change > 0 ? ` (+${change} %)` : ""}</span>}
        </span>
      </div>
      <p className="mt-1 text-xs text-soft">
        Minuten × Pulszone: 1 min in Zone 2 zählt 2, in Zone 4 zählt 4. {plan ? "So viel bringt die Musterwoche." : avg !== null ? "Ø = Schnitt der 4 Wochen davor; mehr als +30 % auf einmal ist riskant." : "Den Vergleich gibt es ab zwei Wochen mit Ausdauer."}
      </p>
    </div>
  );
}

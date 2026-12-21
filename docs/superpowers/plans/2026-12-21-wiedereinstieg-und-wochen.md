# Wiedereinstieg und Wochen blättern – Implementierungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** „Neu einsteigen“ (heute beginnt der Plan bei einer gewählten Einheit der Musterwoche) und eine seitlich wischbare Wochenübersicht auf der Startseite, von der ersten eingetragenen Woche bis zur nächsten Woche.

**Architecture:** Plan-Regeln bleiben reine Funktionen in `src/lib/schedule.ts` (getestet mit `view()`/`ctx()` aus `schedule.test.ts`) und laufen über `planAction` (Rückgängig). Wochen-Logik (Beschriftung, Bereich) kommt als reine Funktionen in `src/lib/weeks.ts`. Die Startseite rendert alle Wochen als Scroll-Snap-Seiten in einer Komponente `WeekStrip`.

**Tech Stack:** React 19, TypeScript, Dexie (IndexedDB, `useLiveQuery`), Tailwind 4, Vitest (`TZ=Europe/Berlin`).

**Specs:** `docs/superpowers/specs/2026-12-21-wiedereinstieg-design.md`, `docs/superpowers/specs/2026-12-21-wochen-blaettern-design.md`

## Global Constraints

- Alle Texte auf Deutsch, Du-Form, Stil wie bestehende Oberfläche.
- „Neu einsteigen“ nur im Modus `continuous`; bei `fixedWeek` nirgends sichtbar.
- Erledigte (`done`) und ausgelassene (`skipped`) Termine werden von keiner neuen Regel verändert.
- Plan-Änderungen laufen über `planAction(fn, msg)` und sind damit rückgängig zu machen.
- Wochen gehen Montag–Sonntag. Vor nur bis zur nächsten Woche, zurück bis zur Woche des frühesten Eintrags.
- Beim Öffnen der Startseite ist immer „Diese Woche“ zu sehen.
- Nach jeder Aufgabe: `npm test` und `npx tsc -b` grün.

## Review Focus

1. Musterwoche, die mit einem Ruhetag endet oder mehrere Ruhetage hintereinander hat: Die „danach“-Zeile überspringt Ruhetage korrekt und läuft über Sonntag→Montag weiter (Test in Task 1).
2. Neustart, wenn heute schon ein Termin erledigt ist: Der erledigte Termin bleibt, und heute kommen trotzdem die gewählten Einheiten dazu (Test in Task 1).
3. Noch gar keine Einträge: Der Streifen zeigt nur diese und nächste Woche, und die Pfeile sind am Ende deaktiviert (Test für `weekRange` in Task 3).
4. Seitliches Wischen auf dem iPhone darf das senkrechte Scrollen bzw. „Ziehen zum Aktualisieren“ nicht auslösen. Prüfung von Hand in Task 4 mit `touch-action: pan-x` auf dem Streifen.
5. Jahreswechsel (Woche 29.12.–4.1.) in der Beschriftung (Test in Task 3).

---

### Task 1: Regel `restartAt` und Auswahl `restartOptions`

**Files:**
- Modify: `src/lib/schedule.ts` (am Ende anhängen)
- Test: `src/lib/schedule.test.ts` (neuer `describe("restartAt")` und `describe("restartOptions")`)

**Interfaces:**
- Produces:
  - `restartAt(days: PlanDay[], today: string, seq: number, ctx: PlanCtx): PlanDay[]`
  - `interface RestartOption { seq: number; refs: TrainingRef[]; after: TrainingRef[] | null; restDaysBetween: number }`
  - `restartOptions(template: TrainingRef[][]): RestartOption[]` – ein Eintrag je Musterwochentag mit Trainings, in Reihenfolge Mo→So. `after` = Trainings des nächsten Trainingstags (zyklisch), `restDaysBetween` = Anzahl Ruhetage dazwischen. `after` ist `null`, wenn es nur einen Trainingstag gibt.

- [ ] **Step 1: Tests schreiben** (mit `TEMPLATE`, `ctx()`, `view()`, `twoWeeks()`, `markDone` aus der Testdatei; `TEMPLATE` = Mo Zone 2, Di Push, Mi Longrun, Do Pull+Z2 kurz, Fr Pause, Sa Intervall, So Beine)

```ts
describe("restartAt", () => {
  it("heute beginnt bei Push, danach Musterwoche in Reihenfolge, Altes wird ausgelassen", () => {
    const days = twoWeeks();                              // 05.–18.10.
    const out = restartAt(days, "2026-10-08", 1, ctx());  // Do 08.: Push (seq 1)
    expect(view(out, "2026-10-06", "2026-10-12")).toEqual([
      "06 Push✗", "07 Longrun✗", "08 Push", "09 Longrun", "10 Pull+Z2 kurz", "11 –", "12 Intervall",
    ]);
    expect(out.find((d) => d.date === "2026-10-08")!.seq).toBe(1);
  });
  it("erledigte Termine heute bleiben, die gewählten kommen dazu", () => {
    const days = markDone(twoWeeks(), "2026-10-08", "Pull");
    expect(view(restartAt(days, "2026-10-08", 1, ctx()), "2026-10-08", "2026-10-08")).toEqual(["08 Pull✓+Push"]);
  });
  it("vergangene erledigte Termine bleiben erledigt", () => {
    const days = markDone(twoWeeks(), "2026-10-06", "Push");
    expect(view(restartAt(days, "2026-10-08", 6, ctx()), "2026-10-06", "2026-10-06")).toEqual(["06 Push✓"]);
  });
});

describe("restartOptions", () => {
  it("listet Trainingstage mit nächster Einheit, Ruhetage übersprungen und zyklisch", () => {
    const o = restartOptions(TEMPLATE);
    expect(o.map((x) => x.seq)).toEqual([0, 1, 2, 3, 5, 6]);
    expect(o.find((x) => x.seq === 3)).toMatchObject({ after: [{ kind: "runPlan", id: 4 }], restDaysBetween: 1 });
    expect(o.find((x) => x.seq === 6)).toMatchObject({ after: [{ kind: "runPlan", id: 1 }], restDaysBetween: 0 });
  });
  it("nur ein Trainingstag: after ist null", () => {
    expect(restartOptions([[{ kind: "routine", id: 1 }], [], [], [], [], [], []])).toEqual([{ seq: 0, refs: [{ kind: "routine", id: 1 }], after: null, restDaysBetween: 0 }]);
  });
});
```

- [ ] **Step 2:** `npx vitest run src/lib/schedule.test.ts`. Erwartet: FAIL (`restartAt` nicht exportiert).
- [ ] **Step 3: Implementieren.** Ablauf von `restartAt`:
  1. `skipOverdue(days, today)`.
  2. Am Tag `today`: `items = [...keptItems, ...itemsFor(seq, ctx)]`, `seq = seq`. Fehlt der Tag, wird er angelegt.
  3. `rebuildFrom(…, addDays(today, 1), ctx)`.
- [ ] **Step 4:** Tests erneut ausführen. Erwartet: PASS, alle bestehenden Tests ebenfalls grün.
- [ ] **Step 5:** Committen: `Plan: Neustart ab heute bei gewähltem Musterwochentag`

### Task 2: Blatt „Neu einsteigen“ und die beiden Einstiege

**Files:**
- Create: `src/components/plan/RestartSheet.tsx`
- Modify: `src/components/plan/OverdueBanner.tsx` (dritter Knopf), `src/screens/Week.tsx` (Knopf oben)

**Interfaces:**
- Consumes: `restartAt`, `restartOptions` aus Task 1; `planAction`, `usePlanNames`/`itemName` bzw. `names.name(ref)`, `getSettings`, `Sheet`.
- Produces: `RestartSheet({ open, onClose, today }: { open: boolean; onClose: () => void; today: string })`

- [ ] **Step 1: `RestartSheet` bauen**
  - Titel: „Womit fängst du heute an?“
  - Ein Knopf je `restartOptions(settings.weekTemplate)`. Hauptzeile: Namen mit „ + “ verbunden. Unterzeile:
    - `restDaysBetween === 0`: „danach: Pull“
    - `restDaysBetween === 1`: „danach: Pause, dann Pull“
    - `restDaysBetween > 1`: „danach: n Tage Pause, dann Pull“
    - `after === null`: keine Unterzeile
  - Tipp → `planAction((d, c) => restartAt(d, today, opt.seq, c), \`Plan startet heute bei ${name}\`)`, danach `onClose()`.
- [ ] **Step 2: OverdueBanner.** Nur bei `settings?.shiftMode === "continuous"` erscheint unter dem Zweierraster ein volle Breite einnehmender Knopf „Neu einsteigen“, der das Blatt öffnet.
- [ ] **Step 3: Week.tsx.** Bei `continuous` steht unter dem Erklärtext der Knopf „Neu einsteigen“. Er ist deaktiviert, solange ein Training mit `planItemId` läuft (`db.drafts.get("current")`).
- [ ] **Step 4: Prüfen im Browser** (Dev-Server `tracker`):
  - Musterwoche anlegen und vergangene Plan-Tage mit offenen Terminen erzeugen. Der Banner zeigt „Neu einsteigen“, das Blatt listet die Tage, ein Tipp ändert „Heute“, und „Rückgängig“ stellt den alten Stand her.
  - Bei Modus „Feste Woche“ ist der Knopf weg.
- [ ] **Step 5:** `npm test`, `npx tsc -b`, dann committen: `Neu einsteigen: Plan heute bei gewählter Einheit beginnen`

### Task 3: Wochen-Helfer

**Files:**
- Create: `src/lib/weeks.ts`, `src/lib/weeks.test.ts`

**Interfaces:**
- Produces:
  - `mondayOf(iso: string): string`
  - `weekRange(earliest: string | null, today: string): string[]` – Montage von `mondayOf(earliest ?? today)` bis zum Montag der nächsten Woche, aufsteigend.
  - `weekLabel(monday: string, today: string): string` – „Diese Woche“, „Letzte Woche“, „Nächste Woche“, sonst Zeitraum:
    - gleicher Monat: „1.–7. Dez.“
    - Monatswechsel: „24. Nov. – 30. Nov.“ bzw. „29. Dez. – 4. Jan.“
    - Monatskürzel per `toLocaleDateString("de-DE", { month: "short" })`.

- [ ] **Step 1: Tests**

```ts
it("mondayOf", () => { expect(mondayOf("2026-12-27")).toBe("2026-12-21"); expect(mondayOf("2026-12-21")).toBe("2026-12-21"); });
it("weekRange ohne Einträge: diese und nächste Woche", () => { expect(weekRange(null, "2026-12-23")).toEqual(["2026-12-21", "2026-12-28"]); });
it("weekRange ab erstem Eintrag", () => { expect(weekRange("2026-12-03", "2026-12-23")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]); });
it("weekLabel", () => {
  const t = "2026-12-23";
  expect(weekLabel("2026-12-21", t)).toBe("Diese Woche");
  expect(weekLabel("2026-12-14", t)).toBe("Letzte Woche");
  expect(weekLabel("2026-12-28", t)).toBe("Nächste Woche");
  expect(weekLabel("2026-12-07", t)).toBe("7.–13. Dez.");
  expect(weekLabel("2026-11-30", t)).toBe("30. Nov. – 6. Dez.");
  expect(weekLabel("2026-12-28", "2027-01-20")).toBe("28. Dez. – 3. Jan.");
});
```

- [ ] **Step 2:** `npx vitest run src/lib/weeks.test.ts`. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren mit `addDays` und `weekdayIndex` aus `src/lib/days.ts`.
- [ ] **Step 4:** Tests erneut ausführen. Erwartet: PASS.
- [ ] **Step 5:** Committen: `Wochen-Helfer: Montag, Bereich, Beschriftung`

### Task 4: `WeekStrip` auf der Startseite

**Files:**
- Create: `src/components/WeekStrip.tsx`
- Modify: `src/screens/Home.tsx` (Überschrift, Wochenkarte und Kennzahlen durch `WeekStrip` ersetzen; „Heute“, „Zuletzt“ und Training-läuft bleiben)

**Interfaces:**
- Consumes: `weekRange`, `weekLabel`, `mondayOf` (Task 3); `Marker`; `fmt`, `localDay`, `parseDay`.
- Produces: `WeekStrip({ today }: { today: string })`

- [ ] **Step 1: Daten**
  - Eine `useLiveQuery` lädt alle `sessions`, `runs`, `planDays` und die `loggedSets` ab dem ersten Montag.
  - `earliest` = kleinstes Datum aus `localDay(session.performedAt)`, `run.date` und `planDay.date`.
  - Je Woche werden Tageszellen und Kennzahlen berechnet, genau wie bisher in `Home.tsx`: Einheiten = Sessions + Läufe, Tonnen = Arbeitssätze, km.
- [ ] **Step 2: Layout**
  - Kopfzeile: Überschrift `weekLabel(…)` (`h1`, Stil wie bisher), rechts die Knöpfe ‹ › (`aria-label` „Vorherige Woche“ / „Nächste Woche“, am Ende jeweils `disabled`).
  - Darunter ein horizontaler Container: `flex overflow-x-auto snap-x snap-mandatory`, Scrollleiste ausgeblendet, `touch-action: pan-x pan-y`.
  - Je Woche eine Seite `w-full shrink-0 snap-start` mit `role="group"` und `aria-label={weekLabel}`. Sie enthält die bisherige 7-Spalten-Karte und das 3er-Kennzahlenraster.
  - Die aktuelle Seite wird per `IntersectionObserver` oder `scrollLeft / clientWidth` bestimmt und steuert Überschrift und Pfeile.
  - Beim ersten Rendern ohne Animation auf „Diese Woche“ springen (`scrollLeft = index * clientWidth`).
  - Pfeile: `scrollTo({ left, behavior: "smooth" })`.
- [ ] **Step 3:** Ist die nächste Woche sichtbar und ein Plan aktiv, steht unter dem Streifen der Link „Nächste Woche ändern“ → `navigate("week?focus=next")`.
- [ ] **Step 4: Prüfen im Browser**
  - Testdaten für 3 Wochen anlegen.
  - Wischen (Trackpad seitlich) und die Pfeile schalten Woche, Überschrift und Kennzahlen um.
  - Beim Neuladen steht „Diese Woche“.
  - Senkrechtes Scrollen über dem Streifen scrollt die Seite.
  - Mit Mobil-Viewport (375 px) ansehen.
- [ ] **Step 5:** `npm test`, `npx tsc -b`, dann committen: `Startseite: Wochen wischen, zurück bis zum ersten Eintrag, vor bis nächste Woche`

### Task 5: „Woche ändern“ bis Ende nächster Woche

**Files:**
- Modify: `src/screens/Week.tsx`

**Interfaces:**
- Consumes: `sundayOf` (days.ts), `useRoute` / `params.focus`, `mondayOf` (Task 3).

- [ ] **Step 1:** Die Abfrage reicht von `today` bis `sundayOf(addDays(today, 7))` statt `addDays(today, 6)`. Vor dem ersten Tag jeder Woche steht eine Zwischenüberschrift: „Diese Woche“ bzw. „Nächste Woche“ (`id="week-next"` auf der zweiten).
- [ ] **Step 2:** Bei `focus=next` nach dem Laden `document.getElementById("week-next")?.scrollIntoView({ block: "start" })`.
- [ ] **Step 3: Prüfen im Browser.** Der Link von der Startseite springt zur nächsten Woche. Ein Training lässt sich über die Wochengrenze ziehen.
- [ ] **Step 4:** `npm test`, `npx tsc -b`, dann committen: `Woche ändern: bis Ende der nächsten Woche, Sprung zur nächsten Woche`

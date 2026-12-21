# Ausdauer: Rad, Schwimmen, Pulszonen – Implementierungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Läufe werden zu Ausdauer-Einheiten mit Sportart (Laufen, Rad indoor/outdoor, Schwimmen mit Stil), Pulszonen aus der Max-HF, Zonen-Check, Vergleich mit dem letzten Mal, Steigerung mit Obergrenze und Puls-Orientierung.

**Architecture:** Tabellen `runs`/`runPlans` und `TrainingRef.kind = "runPlan"` bleiben, sie bekommen neue Felder (Dexie v3 mit Upgrade). Alle Regeln sind reine Funktionen in `src/lib/` (`sports.ts`, `hrZones.ts`, `endurance.ts`, `runTarget.ts`) mit Vitest-Tests. Speichern, Zonen-Schnappschuss und Steigerung passieren zusammen in `saveRun` in einer Transaktion. Die Oberfläche liest nur diese Funktionen.

**Tech Stack:** React 19, TypeScript, Dexie 4, Tailwind 4, Vitest (`TZ=Europe/Berlin`, `fake-indexeddb`).

**Spec:** `docs/superpowers/specs/2026-12-21-ausdauer-sportarten-design.md`

## Global Constraints

- Oberfläche Deutsch, Du-Form. Sportarten heißen „Laufen“, „Rad indoor“, „Rad outdoor“, „Schwimmen“. Stile heißen „Kraul“, „Brust“, „Rücken“, „Delfin“, „gemischt“.
- Interne Namen bleiben: Tabellen `runs`/`runPlans`, Typen `Run`/`RunPlan`, `TrainingRef.kind = "runPlan"`.
- Distanz wird immer in km gespeichert. Schwimmen wird in Metern eingegeben und angezeigt.
- Tempo: Laufen `m:ss /km`, Rad `x,x km/h`, Schwimmen `m:ss /100 m`.
- Zonen in % der Max-HF: Zk = [round(max·(0,4+0,1k)), round(max·(0,5+0,1k))]. Max-HF = `settings.maxHr` ?? 220 − Alter ?? keine Zonen.
- Zeit und Distanz sind beim Eintragen Pflicht, auch indoor. Der Ø-Puls ist optional.
- Kein Garmin-Import, kein Coach, keine Watt- oder Höhenmeter-Werte.
- Nach jeder Aufgabe: `npm test` und `npx tsc -b` grün.

## Review Focus

1. Vorhandene Daten aus v2 (Läufe ohne `sport`) und alte Sicherungen: Nach dem Upgrade bzw. Import ist alles `sport: "run"`, und die App zeigt sie unverändert an (Tests in Task 1).
2. Eine bestehende Einheit bearbeiten: Weder Steigerung noch Zonen-Schnappschuss dürfen sich dabei verdoppeln oder neu berechnen (Test in Task 5).
3. Ohne Alter und ohne Max-HF: Keine Zonen-Zahlen, Hinweis statt Absturz, Orientierung entfällt (Tests in Task 2 und 4).
4. Schwimmen über Bahnen: 40 × 25 m = 1,0 km gespeichert und als „1.000 m“ angezeigt (Test in Task 2).
5. Vergleich, wenn die Sportart einer Art geändert wurde: Einheiten der alten Sportart dürfen nicht als „letztes Mal“ zählen (Test in Task 4).

---

### Task 1: Datenmodell, Migration, Sicherung

**Files:**
- Modify: `src/db/types.ts`, `src/db/db.ts` (Version 3), `src/db/repo.ts` (`importBackup`), `src/lib/presets.ts` (`RUN_DEFAULTS`), `src/db/setup.ts` (wo `runPlans` angelegt werden), `src/screens/Routines.tsx:40` (neue Art)
- Test: `src/db/repo.test.ts`

**Interfaces:**
- Produces in `types.ts`:
  - `type Sport = "run" | "bike_indoor" | "bike_outdoor" | "swim"`
  - `type SwimStyle = "freestyle" | "breaststroke" | "backstroke" | "butterfly" | "mixed"`
  - `type HrZone = 1 | 2 | 3 | 4 | 5`
  - `Run` + `sport: Sport; avgHr: number | null; swimStyle: SwimStyle | null; poolLength: 25 | 50 | null; laps: number | null; hrZone: HrZone | null; hrZoneMin: number | null; hrZoneMax: number | null`
  - `RunPlan` + `sport: Sport; swimStyle: SwimStyle | null; hrZone: HrZone | null; incrementType: "fixed" | "percent" | null; incrementValue: number | null; targetCap: number | null; lastIncreaseOn: string | null`. `targetKind` wird zu `"duration" | "distance" | "none"`.
  - `Settings` + `maxHr: number | null` (Default `null` in `DEFAULT_SETTINGS`)
- Produces in `db.ts`:
  - `RUN_FIELD_DEFAULTS`: Objekt mit allen neuen `Run`-Feldern (`sport: "run"`, Rest `null`)
  - `RUN_PLAN_FIELD_DEFAULTS`: analog für `RunPlan`
  - `normalizeRun(r)`, `normalizeRunPlan(p)`: ergänzen fehlende Felder, vorhandene bleiben

- [ ] **Step 1: Tests schreiben**

```ts
it("Upgrade auf v3 ergänzt Sportart bei alten Läufen und Laufarten", async () => {
  // v2-DB mit gleichem Namen anlegen, Lauf + Laufart ohne neue Felder, schließen, mit AppDB öffnen
  const name = "mig-" + Math.random();
  const old = new Dexie(name); old.version(2).stores({ runs: "++id, date", runPlans: "++id, order" });
  await old.table("runs").add({ date: "2026-12-01", km: 5, seconds: 1800, note: null });
  await old.table("runPlans").add({ name: "Zone 2", targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null, order: 0 });
  old.close();
  const d = new AppDB(name); await d.open();
  expect(await d.runs.toArray()).toMatchObject([{ sport: "run", avgHr: null, hrZone: null }]);
  expect(await d.runPlans.toArray()).toMatchObject([{ sport: "run", hrZone: null, incrementType: null, targetCap: null, lastIncreaseOn: null }]);
});
it("alte Sicherung ohne Sportart wird beim Einspielen ergänzt", async () => {
  const json = JSON.stringify({ app: "tracker", version: 1, data: { runs: [{ date: "2026-12-01", km: 5, seconds: 1800, note: null }], runPlans: [] } });
  await importBackup(json, db);
  expect((await db.runs.toArray())[0]).toMatchObject({ sport: "run", swimStyle: null });
});
```
(Der erste Test braucht die echten v1-Tabellen im `old`-Schema, falls Dexie beim Upgrade meckert. Dann `SCHEMA_V1` exportieren und verwenden.)

- [ ] **Step 2:** `npx vitest run src/db/repo.test.ts`. Erwartet: FAIL (Felder fehlen).
- [ ] **Step 3: Implementieren**
  - `this.version(3).stores({}).upgrade(tx => …)` setzt mit `modify` die Defaults für `runs` und `runPlans`.
  - `importBackup` ruft vor `bulkAdd` für `runs`/`runPlans` die Normalisierung auf.
  - Neue Arten (`Routines.tsx`, `setup.ts`, `RUN_DEFAULTS`) bekommen `...RUN_PLAN_FIELD_DEFAULTS`.
  - Gespeicherte Läufe aus `RunForm` bekommen die Felder spätestens in Task 8. Bis dahin ergänzt `saveRun` fehlende Felder mit `normalizeRun`.
- [ ] **Step 4:** `npm test`, `npx tsc -b`. Erwartet: alles grün.
- [ ] **Step 5:** Committen: `Ausdauer: Datenmodell mit Sportart, Puls und Steigerung, Migration v3`

### Task 2: Sportarten und Pulszonen

**Files:**
- Create: `src/lib/sports.ts`, `src/lib/sports.test.ts`, `src/lib/hrZones.ts`, `src/lib/hrZones.test.ts`

**Interfaces:**
- Produces `sports.ts`:
  - `SPORTS: { id: Sport; label: string }[]` (Reihenfolge: Laufen, Rad indoor, Rad outdoor, Schwimmen)
  - `SWIM_STYLES: { id: SwimStyle; label: string }[]`
  - `sportLabel(s: Sport): string`
  - `swimStyleLabel(s: SwimStyle): string`
  - `tempo(sport: Sport, km: number, seconds: number): { value: string; unit: string } | null` (null, wenn km oder seconds ≤ 0)
  - `fmtDistance(sport: Sport, km: number): string` (Schwimmen `"1.500 m"`, sonst `"18,2 km"`)
  - `kmFromLaps(laps: number, poolLength: 25 | 50): number`
  - `DISTANCE_TOLERANCE_KM: Record<Sport, number>` = `{ run: 0.1, bike_indoor: 0.2, bike_outdoor: 0.2, swim: 0.025 }`
  - `roundDistanceKm(sport: Sport, km: number): number` (Schwimmen auf 0,025, sonst 0,1)
- Produces `hrZones.ts`:
  - `interface ZoneRange { zone: HrZone; min: number; max: number }`
  - `effectiveMaxHr(maxHr: number | null, age: number | null): { value: number; estimated: boolean } | null`
  - `zoneRanges(max: number): ZoneRange[]`
  - `zoneRange(max: number, zone: HrZone): ZoneRange`
  - `zoneCheck(avgHr: number, min: number, max: number): "in" | "high" | "low"`

- [ ] **Step 1: Tests**

```ts
expect(tempo("run", 5, 1800)).toEqual({ value: "6:00", unit: "/km" });
expect(tempo("bike_indoor", 18.2, 2700)).toEqual({ value: "24,3", unit: "km/h" });
expect(tempo("swim", 1.5, 1875)).toEqual({ value: "2:05", unit: "/100 m" });
expect(tempo("run", 0, 1800)).toBeNull();
expect(fmtDistance("swim", 1)).toBe("1.000 m");
expect(fmtDistance("bike_outdoor", 18.24)).toBe("18,2 km");
expect(kmFromLaps(40, 25)).toBe(1);
expect(roundDistanceKm("swim", 1.0123)).toBe(1);
expect(roundDistanceKm("run", 5.356)).toBe(5.4);

expect(effectiveMaxHr(190, 35)).toEqual({ value: 190, estimated: false });
expect(effectiveMaxHr(null, 35)).toEqual({ value: 185, estimated: true });
expect(effectiveMaxHr(null, null)).toBeNull();
expect(zoneRange(190, 2)).toEqual({ zone: 2, min: 114, max: 133 });
expect(zoneRanges(185).map((z) => [z.min, z.max])).toEqual([[93, 111], [111, 130], [130, 148], [148, 167], [167, 185]]);
expect(zoneCheck(128, 114, 133)).toBe("in");
expect(zoneCheck(133, 114, 133)).toBe("in");
expect(zoneCheck(134, 114, 133)).toBe("high");
expect(zoneCheck(110, 114, 133)).toBe("low");
```

- [ ] **Step 2:** Tests ausführen. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren. Für Zahlen `fmt` aus `format.ts`, für Minuten:Sekunden `fmtPace`. Tausenderpunkt bei Metern über `toLocaleString("de-DE")`.
- [ ] **Step 4:** Tests ausführen. Erwartet: PASS.
- [ ] **Step 5:** Committen: `Ausdauer: Sportarten, Tempo und Pulszonen`

### Task 3: Ziele, Arten-Formular und Beschreibung

**Files:**
- Modify: `src/lib/runTarget.ts`, `src/lib/runTarget.test.ts`

**Interfaces:**
- Consumes: `DISTANCE_TOLERANCE_KM`, `fmtDistance`, `zoneRange`, `effectiveMaxHr` (Task 2).
- Produces / changes:
  - `RunTarget` = `Pick<RunPlan, "sport" | "targetKind" | "targetValue" | "paceMin" | "paceMax">`.
  - `checkRun(plan, km, seconds)` nutzt die Toleranz je Sportart. `targetKind "none"` ⇒ `reached: true`. Pace-Check nur bei `sport === "run"`.
  - `describeTarget(plan: RunTarget & Pick<RunPlan, "hrZone">, maxHr?: number | null)`:
    - Beispiele: `"45 min · Zone 2: 114–133"`, `"1.500 m"`, `"Zone 2: 114–133"` (bei `none`) und `"Einfach machen"` (ohne Ziel und Zone).
    - Kennt die App keine Max-HF, steht nur `"Zone 2"`.
  - `RunPlanForm` bekommt `sport`, `swimStyle`, `hrZone`, `incrementType`, `increment` und `cap`, jeweils als string bzw. Union. Die Distanz beim Schwimmen wird im Formular in Metern geführt.
  - `validateRunPlan`:
    - Ist eine Steigerung gesetzt, sind Schritt > 0 und Obergrenze > Ziel Pflicht. Fehlertext für die Obergrenze: `"Die Obergrenze muss über dem Ziel liegen."`
    - Ein Pace-Bereich ist nur bei Laufen erlaubt, bei anderen Sportarten wird er ignoriert.
  - `runPlanFromForm` und `formFromRunPlan` übernehmen alle neuen Felder. `targetCap` wird in derselben Einheit wie `targetValue` gespeichert. Steigerung fest: `incrementValue` in Sekunden bzw. km. Prozent: Zahl wie 10.

- [ ] **Step 1: Tests**

```ts
const z2 = { sport: "run", targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null, hrZone: 2 } as const;
expect(describeTarget(z2, 190)).toBe("45 min · Zone 2: 114–133");
expect(describeTarget(z2, null)).toBe("45 min · Zone 2");
expect(describeTarget({ ...z2, sport: "swim", targetKind: "distance", targetValue: 1.5, hrZone: null }, 190)).toBe("1.500 m");
expect(describeTarget({ ...z2, targetKind: "none", hrZone: null }, 190)).toBe("Einfach machen");
expect(checkRun({ ...z2, sport: "swim", targetKind: "distance", targetValue: 1.5 }, 1.48, 1800).reached).toBe(true);  // 20 m unter Ziel
expect(checkRun({ ...z2, sport: "swim", targetKind: "distance", targetValue: 1.5 }, 1.45, 1800).reached).toBe(false);
expect(validateRunPlan({ ...formFromRunPlan({ ...z2, id: 1, name: "Z2", order: 0, swimStyle: null, incrementType: "fixed", incrementValue: 300, targetCap: 2400, lastIncreaseOn: null }) }).cap).toBe("Die Obergrenze muss über dem Ziel liegen.");
// Rundreise: Form → Plan → Form verliert nichts (Schwimmen in Metern, Steigerung, Zone)
```

- [ ] **Step 2:** Tests ausführen. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren. Bestehende Tests in `runTarget.test.ts` und `presets.test.ts` auf die neuen Felder anpassen.
- [ ] **Step 4:** `npm test`. Erwartet: PASS.
- [ ] **Step 5:** Committen: `Ausdauer: Ziele je Sportart, Zone im Ziel, Steigerung im Arten-Formular`

### Task 4: Vergleich, Steigerung, Orientierung, Fortschritt

**Files:**
- Create: `src/lib/endurance.ts`, `src/lib/endurance.test.ts`

**Interfaces:**
- Consumes: `Run`, `RunPlan`, `roundDistanceKm`, `zoneCheck`, `checkRun`, `mondayOf` (`src/lib/weeks.ts`).
- Produces:
  - `lastComparable(runs: Run[], cur: { id?: number; date: string; sport: Sport; runPlanId: number | null; swimStyle: SwimStyle | null }): Run | null`
    - Gleiche Sportart. Gleiche `runPlanId`, wobei `null` passt zu fehlender oder `null`-Art. Beim Schwimmen gleicher Stil.
    - `date <= cur.date`, nicht `cur.id`. Die jüngste nach Datum, bei gleichem Datum die höhere id.
  - `compareRuns(sport: Sport, last: Run, km: number, seconds: number, avgHr: number | null): { tempo: string | null; hr: string | null }`
    - Beispiele: `tempo`: Rad `"+0,8 km/h"`, Laufen `"−0:12 /km"` (schneller = negativ), Schwimmen `"−0:03 /100 m"`. `hr`: `"−6 Schläge"` bzw. `"+3 Schläge"`, `null`, wenn ein Puls fehlt.
    - Bei gleichem Wert: `"gleich"`.
  - `nextTarget(plan: RunPlan, run: Pick<Run, "km" | "seconds" | "date">, zone: "in" | "high" | "low" | null): { targetValue: number; lastIncreaseOn: string | null } | null`
    - `null` = keine Änderung. Bedingungen und Rundung wie in der Spec. Kalenderwoche über `mondayOf`.
  - `guidance(plan: RunPlan, last: Run | null): { kind: "more" | "same" | "less"; km?: number; seconds?: number; durationSec?: number } | null`
    - `null`, wenn keine Zone an der Art, `last` ohne `avgHr` oder ohne `hrZoneMax`.
    - Dauer- oder freies Ziel ⇒ `km` für `durationSec`. Distanzziel ⇒ `seconds` für `plan.targetValue`.
  - `zoneProgress(runs: Run[]): { before: number; now: number } | null`
    - Eingabe: Einheiten einer Art. Gezählt werden nur die mit `avgHr`, `hrZoneMin`/`hrZoneMax` und `zoneCheck === "in"`.
    - Rückgabe in Sekunden pro km. `now` ist der Schnitt der letzten 3, `before` der Schnitt der 3 jüngsten mit Datum ≤ jüngste − 28 Tage. `null`, wenn eine Gruppe leer ist.

- [ ] **Step 1: Tests**

```ts
const plan = { id: 1, name: "Z2", order: 0, sport: "run", swimStyle: null, targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null,
  hrZone: 2, incrementType: "fixed", incrementValue: 300, targetCap: 3600, lastIncreaseOn: null } as RunPlan;
const run = (o: Partial<Run>): Run => ({ id: 1, date: "2026-12-14", km: 5.2, seconds: 2700, note: null, sport: "run", avgHr: 128, swimStyle: null,
  poolLength: null, laps: null, hrZone: 2, hrZoneMin: 114, hrZoneMax: 135, runPlanId: 1, ...o });

// lastComparable
expect(lastComparable([run({ id: 1 }), run({ id: 2, date: "2026-12-16" }), run({ id: 3, sport: "bike_indoor", date: "2026-12-17" })],
  { date: "2026-12-18", sport: "run", runPlanId: 1, swimStyle: null })?.id).toBe(2);
expect(lastComparable([run({ id: 1, runPlanId: 1 })], { date: "2026-12-18", sport: "run", runPlanId: null, swimStyle: null })).toBeNull();
expect(lastComparable([run({ id: 1, sport: "swim", swimStyle: "breaststroke" })], { date: "2026-12-18", sport: "swim", runPlanId: 1, swimStyle: "freestyle" })).toBeNull();

// compareRuns
expect(compareRuns("bike_indoor", run({ sport: "bike_indoor", km: 17.4, seconds: 2700, avgHr: 134 }), 18, 2700, 128)).toEqual({ tempo: "+0,8 km/h", hr: "−6 Schläge" });
expect(compareRuns("run", run({ km: 5, seconds: 1800 }), 5, 1740, null).tempo).toBe("−0:12 /km");

// nextTarget
expect(nextTarget(plan, { km: 5.2, seconds: 2700, date: "2026-12-14" }, "in")).toEqual({ targetValue: 3000, lastIncreaseOn: "2026-12-14" });
expect(nextTarget({ ...plan, lastIncreaseOn: "2026-12-14" }, { km: 5.2, seconds: 3000, date: "2026-12-16" }, "in")).toBeNull();      // gleiche Woche
expect(nextTarget(plan, { km: 5.2, seconds: 2700, date: "2026-12-14" }, "high")).toBeNull();
expect(nextTarget(plan, { km: 4, seconds: 2000, date: "2026-12-14" }, "in")).toBeNull();                                           // Ziel verfehlt
expect(nextTarget({ ...plan, targetValue: 3500 }, { km: 7, seconds: 3500, date: "2026-12-14" }, "in")?.targetValue).toBe(3600);  // Obergrenze
expect(nextTarget({ ...plan, incrementType: "percent", incrementValue: 10 }, { km: 5.2, seconds: 2700, date: "2026-12-14" }, "in")?.targetValue).toBe(3000); // 49,5 → 50 min
expect(nextTarget({ ...plan, targetValue: 3600 }, { km: 7, seconds: 3600, date: "2026-12-14" }, "in")).toBeNull();                 // schon an der Grenze

// guidance
expect(guidance(plan, run({}))).toEqual({ kind: "more", km: 5.4, durationSec: 2700 });
expect(guidance(plan, run({ km: 5, seconds: 2400 }))).toEqual({ kind: "more", km: 5.8, durationSec: 2700 });   // 8:00 /km auf 45 min, +3 %
expect(guidance(plan, run({ avgHr: 132 }))).toEqual({ kind: "same", km: 5.2, durationSec: 2700 });
expect(guidance(plan, run({ avgHr: 140 }))).toEqual({ kind: "less", km: 5, durationSec: 2700 });
expect(guidance({ ...plan, targetKind: "distance", targetValue: 5 }, run({ km: 5, seconds: 1920 }))).toEqual({ kind: "more", seconds: 1862 });
expect(guidance(plan, run({ avgHr: null }))).toBeNull();
expect(guidance({ ...plan, hrZone: null }, run({}))).toBeNull();

// zoneProgress: 3 alte (Nov) mit 405 s/km, 3 neue (Dez) mit 380 s/km, eine „zu hoch“ wird ignoriert
```

- [ ] **Step 2:** Tests ausführen. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren.
  - Rundung bei `nextTarget`: Dauer auf ganze Minuten, Distanz mit `roundDistanceKm`.
  - Prozent-Schritt: `targetValue · (1 + v/100)`, dann runden.
  - Ist der gerundete Wert gleich dem alten Ziel, gibt `nextTarget` `null` zurück.
- [ ] **Step 4:** Tests ausführen. Erwartet: PASS.
- [ ] **Step 5:** Committen: `Ausdauer: Vergleich, Steigerung mit Obergrenze, Puls-Orientierung, Fortschritt in der Zone`

### Task 5: Speichern mit Zonen-Schnappschuss und Steigerung

**Files:**
- Modify: `src/db/repo.ts` (`saveRun`), `src/db/repo.test.ts`

**Interfaces:**
- Consumes: `effectiveMaxHr`, `zoneRange`, `zoneCheck` (Task 2), `checkRun` (Task 3), `nextTarget` (Task 4), `currentAge` (`src/lib/profile.ts`), `getSettings`.
- Produces: `saveRun(run: Omit<Run, "id" | "hrZone" | "hrZoneMin" | "hrZoneMax"> & Partial<Pick<Run, "hrZone" | "hrZoneMin" | "hrZoneMax">>, id?: number, database?): Promise<number>`
  - **Neu (ohne id):** Hat die Art eine Zone und die App kennt eine Max-HF, werden `hrZone`, `hrZoneMin` und `hrZoneMax` gesetzt, sonst `null`. Dann `nextTarget` mit dem Zonen-Check (`null`, wenn kein Puls oder keine Zone). Bei einem Ergebnis wird die Art aktualisiert. Alles in einer Transaktion über `runs`, `runPlans`, `planDays` und `settings`.
  - **Bearbeiten (mit id):** Die vorhandenen `hrZone*`-Felder bleiben, keine Steigerung.

- [ ] **Step 1: Tests**

```ts
it("neue Einheit speichert Zonen-Grenzen und steigert die Art einmal pro Woche", async () => {
  await db.settings.update("profile", { maxHr: 190 });
  const pid = (await db.runPlans.add({ ...RUN_PLAN_FIELD_DEFAULTS, name: "Z2", order: 0, targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null,
    hrZone: 2, incrementType: "fixed", incrementValue: 300, targetCap: 3600 })) as number;
  const base = { ...RUN_FIELD_DEFAULTS, date: "2026-12-14", km: 5.2, seconds: 2700, note: null, avgHr: 128, runPlanId: pid };
  const id = await saveRun(base, undefined, db);
  expect(await db.runs.get(id)).toMatchObject({ hrZone: 2, hrZoneMin: 114, hrZoneMax: 133 });
  expect(await db.runPlans.get(pid)).toMatchObject({ targetValue: 3000, lastIncreaseOn: "2026-12-14" });
  await saveRun({ ...base, date: "2026-12-16", seconds: 3000 }, undefined, db);
  expect((await db.runPlans.get(pid))!.targetValue).toBe(3000);
});
it("Bearbeiten ändert weder Grenzen noch Ziel", async () => {
  // wie oben speichern, dann maxHr auf 200 setzen und dieselbe Einheit mit id und anderem avgHr speichern:
  // hrZoneMin/Max unverändert 114/133, targetValue unverändert 3000
});
it("ohne Max-HF und Alter: keine Grenzen, Steigerung trotzdem, wenn kein Puls", async () => { /* hrZone* null, targetValue 3000 */ });
```

- [ ] **Step 2:** Tests ausführen. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren.
- [ ] **Step 4:** `npm test`. Erwartet: PASS.
- [ ] **Step 5:** Committen: `Ausdauer: Speichern mit Zonen-Schnappschuss und Steigerung`

### Task 6: Profil – Max-HF und Zonen

**Files:**
- Modify: `src/screens/Profile.tsx`

**Interfaces:**
- Consumes: `effectiveMaxHr`, `zoneRanges`, `currentAge`, `BufferedNumber`.

- [ ] **Step 1: Bauen.** Im Abschnitt „Über dich“ kommt das Feld „Max. Herzfrequenz“ dazu (Schläge/min, ganze Zahl, gültig 120–230, leer erlaubt). Darunter steht eine kleine Tabelle „Deine Pulszonen“ mit Z1–Z5 und Schlägen.
  - Ist der Wert geschätzt: `"Geschätzt aus deinem Alter (220 − Alter). Trag deine Max-HF aus Garmin Connect ein, dann passen die Zonen zur Uhr."`
  - Ohne Alter und Max-HF: `"Trag im Profil dein Alter oder deine Max-HF ein, dann siehst du deine Zonen."`
- [ ] **Step 2: Im Browser prüfen.** Wert 190 eintragen ⇒ Zone 2 zeigt 114–133. Feld leeren ⇒ Schätzung aus dem Alter.
- [ ] **Step 3:** `npx tsc -b`, dann committen: `Profil: Max-HF und Pulszonen`

### Task 7: Ausdauer-Arten unter „Pläne“

**Files:**
- Modify: `src/screens/Routines.tsx` (Abschnitt „Laufen“ → „Ausdauer“), `src/screens/RunPlanEdit.tsx`

**Interfaces:**
- Consumes: `RunPlanForm` und Validierung (Task 3), `SPORTS`, `SWIM_STYLES`, `zoneProgress` (Task 4), `tempo`.

- [ ] **Step 1: Routines.** Der Abschnitt heißt „Ausdauer“.
  - Eine neue Art fragt die Sportart als Segmente über dem Namensfeld ab, Standard Laufen. Platzhalter: `"Neue Ausdauer-Art, z. B. Rad Zone 2"`.
  - In der Liste steht hinter dem Namen die Sportart, darunter `describeTarget`.
- [ ] **Step 2: RunPlanEdit.** Felder in dieser Reihenfolge:
  1. Name
  2. Sportart (Segmente)
  3. Stil (nur Schwimmen; „beim Eintragen wählen“ + 5 Stile)
  4. Ziel (Dauer / Distanz / keins). Distanz in km bzw. beim Schwimmen in m.
  5. Pulszone (keine, 1–5), darunter bei gewählter Zone die Schläge aus dem Profil
  6. Pace-Bereich (nur Laufen)
  7. Steigerung (keine / fest / Prozent), Schritt und „bis höchstens“, nur bei Dauer- oder Distanzziel

  Bei Zone und genug Daten folgt darunter die Zeile „Tempo in Zone 2: vor 4 Wochen …, jetzt …“ (`zoneProgress` + `tempo`). Titel „Ausdauer-Art“, Löschen-Knopf „Ausdauer-Art löschen“.
- [ ] **Step 3: Im Browser prüfen.**
  - Art „Rad Zone 2“ anlegen: Rad indoor, 45 min, Zone 2, +5 min bis 60 min. Speichern und wieder öffnen, alle Werte sind noch da.
  - Ungültige Obergrenze zeigt den Fehlertext.
- [ ] **Step 4:** `npm test`, `npx tsc -b`, dann committen: `Pläne: Ausdauer-Arten mit Sportart, Zone und Steigerung`

### Task 8: Eintragen-Formular

**Files:**
- Modify: `src/screens/RunForm.tsx`

**Interfaces:**
- Consumes: alles aus Tasks 2–5. `lastComparable`, `compareRuns`, `guidance`, `tempo`, `kmFromLaps`, `fmtDistance`, `saveRun`.

- [ ] **Step 1: Bauen.** Von oben nach unten:
  1. **Kopf-Karte** (bei Art): Ziel per `describeTarget`. Darunter die Orientierung aus `guidance` mit `lastComparable`, z. B.:
     - `"Du hattest Luft: in 45 min sind etwa 5,4 km drin (letztes Mal 5,2 km bei Ø 128, Zone bis 133)."`
     - `"Gleiches Tempo wie letztes Mal: etwa 5,2 km."`
     - `"Letztes Mal zu hoch, heute etwas langsamer: etwa 5,0 km."`
     Bei Distanzziel steht die Zeit (`clock`) statt km.
  2. **Sportart** als Segmente.
     - Fest, wenn der Eintrag aus einem Plan-Termin kommt oder eine Art gewählt ist.
     - Freier neuer Eintrag: vorbelegt mit der Sportart der jüngsten Einheit, sonst Laufen.
  3. **Art (optional, nur freie Einträge):** Auswahl „Keine“ + Arten dieser Sportart.
  4. **Schwimmen:** Stil (Pflicht; vorbelegt mit dem Stil der Art, sonst dem zuletzt genutzten, sonst Kraul). Umschalter „Meter / Bahnen“. Bei Bahnen gibt es die Bahnlänge 25/50 (vorbelegt mit der letzten) und die Anzahl Bahnen, die Meter stehen live daneben.
  5. Datum, Distanz (km bzw. m), Zeit h:m:s, **Ø-Puls (optional)**.
  6. **Tempo-Anzeige** über `tempo()` statt fest min/km.
  7. **Check-Karte:** Ziel ✓/nicht erreicht, Pace-Bereich (nur Laufen), Zone `"Ø 128 · Zone 2 ✓"` / `"zu hoch"` / `"unter der Zone"`. Beim Bearbeiten mit den gespeicherten Grenzen, beim Neuen mit den aktuellen.
  8. **„Letztes Mal“-Karte:** Datum, Distanz, Zeit, Tempo, Ø-Puls des letzten Mals, dazu `compareRuns`. Sichtbar, sobald Distanz und Zeit stehen und es ein letztes Mal gibt.
  9. Notiz, Speichern („Speichern“), Löschen.

  Titel: Name der Art bzw. `sportLabel` bzw. beim Bearbeiten „<Sportart> bearbeiten“. Toast „Gespeichert“. Wurde die Art gesteigert: `"Gespeichert – nächstes Ziel: 50 min"`.
- [ ] **Step 2: Im Browser prüfen.**
  - Freier Rad-indoor-Eintrag zeigt km/h.
  - Schwimmen mit 40 Bahnen × 25 m ergibt 1.000 m und das Tempo pro 100 m.
  - Ein Plan-Termin „Rad Zone 2“ zeigt Zone und Orientierung. Ø-Puls über der Zone ⇒ „zu hoch“.
  - Zweiter Eintrag zeigt den Vergleich. Speichern steigert das Ziel einmal.
- [ ] **Step 3:** `npm test`, `npx tsc -b`, dann committen: `Eintragen: Sportart, Schwimmen mit Bahnen, Puls, Zone, Vergleich und Orientierung`

### Task 9: Heute-Karte, Verlauf, Startseite, Texte

**Files:**
- Modify: `src/components/plan/TodayPlan.tsx` (TodayCard runPlan-Zweig), `src/screens/History.tsx`, `src/components/WeekStrip.tsx`, `src/screens/Home.tsx` (Knopf „Lauf eintragen“), `src/components/setup/StepRuns.tsx`, `src/screens/Tour.tsx`, `src/components/plan/names.ts` falls Texte

**Interfaces:**
- Consumes: `describeTarget`, `guidance`, `lastComparable`, `sportLabel`, `swimStyleLabel`, `fmtDistance`, `tempo`, `zoneCheck`.

- [ ] **Step 1: TodayCard.** Unter dem Namen stehen die Sportart und `describeTarget` mit Zone, darunter die Orientierung als eine Zeile wie in Task 8. Die Daten kommen aus einer `useLiveQuery` auf `runs` und `settings`.
- [ ] **Step 2: Verlauf.**
  - Titel `"<Sportart>, <fmtDistance>"`, beim Schwimmen `"Schwimmen (Kraul), 1.500 m"`.
  - Meta: `"<Datum>, <clock>, <tempo value> <unit>"`.
  - Mit Puls und Zone wird angehängt: `" · Ø 128 · Zone 2 ✓"` bzw. `" · zu hoch"` / `" · unter der Zone"`.
- [ ] **Step 3: Startseite.** Die Kennzahl „gelaufen“ wird zu „Ausdauer“ mit der Summe der `seconds` der Woche, angezeigt als `"2:15 h"` (unter einer Stunde `"45 min"`). Der Knopf „Lauf eintragen“ wird zu „Ausdauer eintragen“.
- [ ] **Step 4: Texte.** In `StepRuns` und `Tour` wird „Laufart“/„Laufziele“ zu „Ausdauer-Art“/„Ausdauer-Ziele“, wo alle Sportarten gemeint sind.
- [ ] **Step 5: Im Browser prüfen** (Handy-Größe):
  - Heute-Karte mit Zone-2-Rad zeigt den Bereich.
  - Der Verlauf zeigt Rad- und Schwimm-Einträge korrekt.
  - Die Wochenkennzahl zeigt die Zeit.
- [ ] **Step 6:** `npm test`, `npx tsc -b`, dann committen: `Ausdauer überall: Heute-Karte, Verlauf, Startseite, Texte`

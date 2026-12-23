# Coach

**Ziel:** Ein Coach mit festen Regeln behält die Woche im Blick: Ausdauer-Minuten, Anteil locker/hart, Sportmix, Kraft-Einheiten, Sätze je Muskelgruppe und Ruhetage. Er sagt, wenn etwas zu viel wird oder zu kurz kommt. Das gilt für die Musterwoche beim Planen (**Plan-Check**) und für das, was in der laufenden Woche wirklich eingetragen wurde (**Wochen-Check**). Jeder Tipp lässt sich wegtippen.

## Warum

Wer einen Plan durchzieht, verliert leicht den Überblick: Übungen werden ausgelassen, Läufe werden zu hart, eine Muskelgruppe kommt zu kurz. Beim Planen ist nicht zu sehen, ob die Woche insgesamt ausgewogen ist. Die nötigen Daten liegen schon vor (Sätze, Muskelgruppen, Ausdauer-Dauer, Puls, Zonen, Musterwoche). Der Coach war beim Ausdauer-Schritt bewusst zurückgestellt.

## Ziele

- **Wochenbilanz** von Montag bis Sonntag:
  - Ausdauer-Minuten gegen ein Ziel
  - Anteil locker (Zone 1–2) zu hart (Zone 3–5)
  - Sportmix (Minuten je Sportart)
  - Kraft-Einheiten
  - Arbeitssätze je Muskelgruppe
  - Ruhetage
- **Hinweise** nach festen Regeln, z. B. „Beine: erst 2 von 8 Sätzen, und diese Woche ist keine Beinübung mehr geplant.“
- **Plan-Check** unter „Pläne“ (Musterwoche): dieselben Regeln auf eine Woche angewendet, in der alles Geplante gemacht wird.
- **Startseite:** kompakte Karte mit dem wichtigsten Hinweis, Antippen öffnet die Wochenbilanz. Am Montag wird stattdessen einmal die Bilanz der Vorwoche gezeigt.
- **Wegtippen** je Hinweis: „Diese Woche ausblenden“ oder „Für diesen Plan ausblenden“.
- **Richtwerte** je Fokus (Gym/Hybrid/Cardio) vorbelegt, unter „Ich“ → „Coach“ änderbar, Coach dort auch abschaltbar.

## Nicht-Ziele

- Kein Coach, der Pläne selbst ändert oder Trainings anlegt. Er gibt nur Hinweise.
- Keine Zeit-in-Zonen aus Pulskurven. Die kommen erst mit einem .fit-Import. Bis dahin zählt die ganze Einheit für die Zone ihres Durchschnittspulses.
- Keine Erholungswerte (Ruhepuls, Schlaf, Gefühl).
- Kein Kalender und keine Ziele. Das sind die nächsten Schritte.
- Keine Benachrichtigungen. Der Coach meldet sich nur in der App.

## Anti-Ziele

- Der Coach darf nicht nerven: Unter der Woche kommt kein „zu wenig“, solange die noch geplanten Einheiten reichen. Jeder Hinweis ist mit einem Tipp weg.
- Eintragen und Trainieren werden nicht langsamer. Der Coach rechnet nur beim Anzeigen.
- Bestehende Daten und Sicherungen bleiben gültig. Neue Felder liegen nur in `settings`, mit Standardwerten.

## Richtwerte (abgesegnet am 23.12.2026)

| | Gym | Hybrid | Cardio |
|---|---|---|---|
| Ausdauer-Minuten pro Woche (Ziel) | 90 | 150 | 240 |
| Anteil locker (Zone 1–2) mindestens | 80 % | 80 % | 80 % |
| Kraft-Einheiten pro Woche | 3–5 | 2–4 | 2–3 |
| Arbeitssätze große Muskelgruppen (Brust, Rücken, Beine, Schultern) | 10–20 | 8–16 | 4–10 |
| Arbeitssätze Arme, Bauch | 5–12 | 4–10 | 0–6 |
| Ruhetage mindestens | 1 | 1 | 1 |

Feste Regeln (nicht einstellbar):
- 80/20 wird erst ab 90 Ausdauer-Minuten in der Woche bewertet.
- „Zu schnell gesteigert“: mehr als 30 % über dem Schnitt der letzten 4 Wochen. Das gilt für die Ausdauer-Minuten und für die Sätze je Muskelgruppe. Bewertet wird nur, wenn mindestens 2 der 4 Wochen Einträge haben und der Schnitt mindestens 60 min bzw. 6 Sätze beträgt.
- Gleichgewicht: Rücken bekommt weniger als 70 % von Brust und Schultern zusammen. Bewertet ab 8 Sätzen Brust und Schultern.

## Wie gezählt wird

- **Sätze:** abgehakte Arbeitssätze (`LoggedSet.completed && !isWarmup`) in der Woche, gezählt für die Muskelgruppe der Übung. Unbekannte Gruppen werden nicht gezählt.
- **Kraft-Einheiten:** gespeicherte Trainings (`sessions`) in der Woche.
- **Ausdauer-Minuten:** `Run.seconds` aller Einheiten der Woche, je Sportart summiert.
- **Locker oder hart** je Einheit:
  1. Intervalle zählen als hart.
  2. Durchschnittspuls vorhanden und Max-HF bekannt: Liegt er unter der Untergrenze von Zone 3, ist die Einheit locker, sonst hart.
  3. Sonst gilt die beim Speichern gemerkte Zone (`Run.hrZone`), danach die Zone der Art (`RunPlan.hrZone`).
  4. Sonst ist die Einheit „ohne Puls“ und zählt nicht in die Quote.
- **Ruhetage:** Tage ohne Training und ohne Ausdauer-Einheit.

## Hochrechnung (Wochen-Check)

Erwartet = Eingetragenes + offene Termine (`planned`) ab heute bis Sonntag aus dem Wochenplan. Ein offener Termin bringt mit, was die Musterwoche für ihn vorsieht (siehe Plan-Check).

- **Zu wenig** (Ausdauer-Minuten, Kraft-Einheiten, Sätze je Muskelgruppe): nur wenn auch die Hochrechnung unter dem Ziel liegt. Ist das Ziel nur mit den geplanten Terminen erreicht, steht in der Bilanz „auf Kurs“, ohne Hinweis. Am Sonntag sind nur noch die offenen Termine von heute dabei, damit gilt dann der echte Stand.
- **Zu viel** (Sätze über der Obergrenze, Kraft-Einheiten über der Obergrenze, zu hoher Anteil hart, zu schnell gesteigert, keine Ruhetage): nach dem Eingetragenen, sofort. Für „keine Ruhetage“ und den Anteil hart gilt die Hochrechnung, weil das sonst erst am Sonntag auffällt.
- **Gleichgewicht:** nach der Hochrechnung.

## Plan-Check (Musterwoche)

Eine Woche, in der jedes Training der Musterwoche einmal gemacht wird:
- **Krafttraining:** Arbeitssätze aus den Satzvorlagen (`setTemplates` vom Typ `working`) je Muskelgruppe. Kommt ein Plan zweimal vor, zählt er doppelt.
- **Ausdauer-Art:**
  - Ziel nach Zeit: diese Dauer.
  - Intervalle: Summe der Einheiten nach Zeit plus Pausen, sofern alle Einheiten eine Zeit haben.
  - Sonst der Median der letzten 5 Einheiten dieser Art.
  - Ohne Werte gilt die Art als „ohne Dauer“ und wird in der Bilanz erwähnt.
- **Intensität der Art:** Intervalle zählen als hart. Sonst gilt die Zone der Art. Ohne Zone ist die Art „ohne Puls“.
- **Ruhetage:** Tage der Musterwoche ohne Training.
- „Zu schnell gesteigert“ wird beim Plan-Check nicht bewertet.

Angezeigt wird der Plan-Check unter „Pläne“ unter der Musterwoche: Hinweise und eine kurze Zusammenfassung („150 min Ausdauer, 85 % locker, 3× Kraft“), ein Tipp darauf öffnet die Bilanz der Musterwoche.

## Hinweise

Jeder Hinweis hat einen Schlüssel, z. B. `sets-low:Beine`, `sets-high:Brust`, `endurance-low`, `hard-high`, `strength-low`, `strength-high`, `rest-none`, `ramp-endurance`, `ramp-sets:Brust`, `balance-pull`. Dazu kommen eine Gewichtung für die Reihenfolge (zu viel vor zu wenig, große Abweichung vor kleiner) und ein Text in Du-Form, der sagt, was fehlt bzw. zu viel ist und ob noch etwas geplant ist.

**Wegtippen** (`settings.coachDismissed`):
- **Diese Woche ausblenden:** gilt nur für den Wochen-Check dieser Woche (`{ key, week: Montag }`).
- **Für diesen Plan ausblenden:** gilt im Plan-Check und in jedem Wochen-Check, solange der Plan-Wert dieser Regel gleich bleibt (`{ key, planValue }`). Ändert sich der Plan, z. B. von 6 auf 8 Sätze Beine, darf der Hinweis wiederkommen. Hinweise ohne Plan-Wert, etwa „zu schnell gesteigert“, haben nur „Diese Woche“.
- Unter „Ich“ → „Coach“: „Ausgeblendete Hinweise wieder zeigen“.

## Oberfläche

- **Startseite:** Die Karte „Coach“ sitzt unter dem Wochenstreifen und zeigt den wichtigsten Hinweis plus eine Zeile Stand („95 von 150 min · 2 von 2–4× Kraft“). Ohne Hinweis steht „Alles im Rahmen“. Antippen öffnet `#/coach`. Am Montag zeigt die Karte die Vorwoche, bis sie weggetippt wird (`settings.coachRecapSeen = Montag`). Ohne Einträge und ohne Musterwoche wird keine Karte gezeigt.
- **Wochenbilanz `#/coach`:**
  - Wochen blättern mit ‹ ›
  - Hinweise oben
  - darunter Balken für Ausdauer (Minuten gegen Ziel, Anteil locker/hart/ohne Puls, Sportmix), Kraft (Einheiten, Sätze je Muskelgruppe mit Zielbereich) und Ruhetage
  - Zu jedem Balken: eingetragen, dazu der noch geplante Anteil heller
- **Plan-Check:** Karte unter der Musterwoche. `#/coach?plan=1` zeigt dieselbe Bilanz für die Musterwoche.
- **„Ich“ → „Coach“:**
  - Schalter an/aus
  - Richtwerte des Fokus, jede Zahl änderbar, mit „Auf Standard zurücksetzen“
  - „Ausgeblendete Hinweise wieder zeigen“

## Daten (nur `settings`, keine neue Tabelle, kein Dexie-Upgrade)

- `coachEnabled: boolean` (Standard `true`)
- `coachTargets: Partial<CoachTargets>`: eigene Werte. Was fehlt, kommt aus dem Fokus.
- `coachDismissed: { key: string; week?: string; planValue?: number }[]`
- `coachRecapSeen: string | null` (Montag der Woche, deren Rückblick weggetippt wurde)

`CoachTargets = { enduranceMin, easyShare, strengthMin, strengthMax, bigSetsMin, bigSetsMax, smallSetsMin, smallSetsMax, restDaysMin }`

`getSettings` prüft und ergänzt die Felder wie bei den anderen Einstellungen. So passen auch ältere Sicherungen.

## Ansätze

- **Gewählt:** reine Funktionen in `src/lib/coach.ts`. Eingabe ist eine „Woche in Zahlen“ (Ist, Geplant, Vorwochen), Ausgabe sind Bilanz und Hinweise. Sammeln aus der Datenbank in `src/db/coach.ts`. Plan-Check und Wochen-Check nutzen dieselben Regeln, nur mit anderer Eingabe. Gut testbar.
- Hinweise beim Speichern erzeugen und ablegen: verworfen, weil sie bei Änderungen am Plan oder an Einträgen veralten.

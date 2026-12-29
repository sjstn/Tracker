# Tracker

Trainings-App fürs iPhone: Krafttraining mit automatischer Progression, Läufe und Körpergewicht.
Umsetzung der Planung „Gym Tracker – Milestone 1“ (anml) als reine Web-App: **alle Daten bleiben auf dem Gerät**, kein Server, kein Konto, kostenlos hostbar auf Cloudflare Pages oder GitHub Pages.

## Funktionen

- **Pläne** mit Übungen, Aufwärm- und Arbeitssätzen
- **Progression** (doppelte Progression): Erreichst du in einem Satz die obere Wiederholungszahl, schlägt die App beim nächsten Mal mehr Gewicht vor und startet wieder bei der unteren Zahl. Sonst gleiches Gewicht, eine Wiederholung mehr.
  - Historie gilt je Übung und Satz-Nummer, planübergreifend
  - Einstellungen werden vererbt: Satz → Übung im Plan → Standard unter „Ich“ → „Trainingsregeln“
  - Standard: 5–8 Wdh., +2,5 kg, Aufwärmen mit 50 % vom Arbeitsgewicht
- **Training**: Vorschläge als Platzhalter, mit ✓ abhaken übernimmt sie, Pausen-Timer mit Ton, Bildschirm bleibt an, übersteht Schließen der App
- **Übungsbibliothek** (49 Übungen) plus eigene, mit Bestwert, geschätztem 1RM und Verlauf
- **Läufe** mit Pace, **Körpergewicht** mit Verlauf und BMI
- **Wochenübersicht**, Verlauf mit Bestwert-Markierung
- Offline-fähig, installierbar auf dem Home-Bildschirm, Hell- und Dunkelmodus
- **Sicherung** als JSON-Datei (iPhone: Teilen-Menü → „In Dateien sichern“)
- **Plan importieren** (Pläne → Trainings): Trainings, Ausdauer-Arten und optional die Musterwoche aus einer Plan-Datei, siehe unten

## Technik

| Bereich | Planung (anml) | Hier |
|---|---|---|
| Frontend | React 19, TypeScript, Tailwind 4 | gleich, mit Vite |
| Daten | Laravel + SQLite auf dem Server | IndexedDB (Dexie) auf dem Gerät |
| Tests | Pest | Vitest (+ fake-indexeddb) |
| Hosting | Server/Docker | statisch, Cloudflare Pages |

Die Tabellen entsprechen dem Plan: `exercises`, `routines`, `routineExercises`, `setTemplates`, `sessions`, `loggedExercises`, `loggedSets`, `bodyweight`, dazu `runs`. Die User-Tabelle entfällt, ihre Felder liegen in `settings`.

## Entwickeln

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Progression und Datenbank
npm run build    # erzeugt dist/
```

Auf dem iPhone im selben WLAN testen: `npm run dev -- --host` und die angezeigte Netzwerk-Adresse öffnen.

## Veröffentlichen

Projekt auf GitHub hochladen (Repo vorher auf github.com leer anlegen):

```bash
git init
git add .
git commit -m "Erste Version"
git branch -M main
git remote add origin https://github.com/DEIN-NAME/Tracker.git
git push -u origin main
```

### Cloudflare Pages (empfohlen)

1. dash.cloudflare.com → „Workers & Pages“ → „Create“ → „Pages“ → „Connect to Git“, Repo wählen
2. Framework preset: **None**, Build command: `npm run build`, Build output directory: `dist`
3. „Save and Deploy“ → läuft unter `https://tracker.pages.dev`

Jeder `git push` veröffentlicht automatisch. Private Repos sind möglich.

### GitHub Pages (Alternative)

Repo → Settings → Pages → Source: **GitHub Actions**. Der Workflow in `.github/workflows/github-pages.yml` testet, baut und veröffentlicht bei jedem Push nach `https://DEIN-NAME.github.io/Tracker/`. Im Gratis-Tarif muss das Repo öffentlich sein (nur der Code, deine Daten bleiben auf dem Handy).

## Aufs iPhone

1. Adresse in **Safari** öffnen
2. Teilen-Symbol → **„Zum Home-Bildschirm“**
3. Ab jetzt über das Icon starten

Wichtig: Nur als Home-Bildschirm-App behält iOS die Daten dauerhaft. Im normalen Safari-Tab kann iOS Website-Daten nach längerer Nichtnutzung löschen. Unabhängig davon regelmäßig unter „Ich“ → „Daten und Sicherung“ eine Datei in iCloud Drive ablegen.

Updates kommen automatisch: Nach einem Push lädt die App beim nächsten Öffnen die neue Version.

## Plan-Datei (Format „tracker-plan“)

Unter Pläne → Trainings → „Plan importieren“. Anders als „Sicherung laden“ ersetzt der Import nicht alles: Er legt Trainings, Ausdauer-Arten und fehlende Übungen an und übernimmt auf Wunsch die Musterwoche. Trainings, Läufe, Gewicht und Ziele bleiben unberührt. Beispiel: [`docs/plaene/winterplan.json`](docs/plaene/winterplan.json).

```jsonc
{
  "format": "tracker-plan", "version": 1,
  "name": "Mein Plan",
  "notes": ["Nur zum Lesen in der Vorschau, wird nicht gespeichert"],
  "exercises": [
    // muscleGroup: Brust, Rücken, Beine, Schultern, Arme, Bauch
    { "name": "Klimmzug", "aliases": ["Klimmzüge"], "muscleGroup": "Rücken" }
  ],
  "routines": [
    { "name": "Pull", "exercises": [
      // exercise: Name oder Alias aus "exercises"; warmupSets 0–5 (optional), sets 1–10, reps [von, bis], incrementKg optional
      { "exercise": "Klimmzug", "warmupSets": 1, "sets": 3, "reps": [6, 10], "incrementKg": 2.5 }
    ] }
  ],
  "runPlans": [
    // sport: run, bike_indoor, bike_outdoor, swim; hrZone 1–5 optional; incrementMinutes und capMinutes nur zusammen
    { "name": "Zone 2", "sport": "run", "targetMinutes": 45, "hrZone": 2, "incrementMinutes": 1, "capMinutes": 50 }
  ],
  "week": {                     // optional
    "shiftMode": "fixedWeek",   // oder "continuous" (fortlaufend)
    "days": [[{ "routine": "Pull" }], [{ "runPlan": "Zone 2" }], [], [], [], [], []]  // genau 7 Tage ab Montag
  }
}
```

- **Übungen** werden über Namen, dann Aliase gesucht (Groß-/Kleinschreibung egal). Die Zuordnung lässt sich in der Vorschau ändern; ohne Treffer wird eine eigene Übung angelegt. Vorhandene Übungen werden nie geändert.
- **Gleicher Name** wie ein vorhandenes Training: „Als Kopie anlegen“ (Standard, z. B. „Push (2)“) oder „Ersetzen“ (gleiche ID, damit Woche und Verlauf passen).
- **Gespeichert** wird: Wiederholungsbereich und Steigerung (kg) an der Übung im Plan, Aufwärmsätze vor den Arbeitssätzen. Ausdauer-Arten bekommen ein Dauer-Ziel; Minuten werden in Sekunden umgerechnet.
- Alles in einer Transaktion: Bei einem Fehler bleibt der alte Stand. Während eines laufenden Trainings ist der Import gesperrt.

## Struktur

```
src/db/types.ts          Datenmodell
src/db/db.ts             Datenbank, Standardwerte, Übungsbibliothek
src/db/repo.ts           Training starten/speichern, Sicherung
src/lib/progression.ts   Progressions-Engine (reine Funktionen, getestet)
src/screens/             Bildschirme
src/components/          UI-Bausteine, Diagramm, Übungsauswahl
public/_headers          Cache-Regeln für Cloudflare Pages
```

## Ideen für später

- Abbau bei Stagnation (z. B. nach 3 verfehlten Trainings −10 %)
- Supersätze, RPE, Notizen pro Satz
- Sync zwischen Geräten über Cloudflare Workers + D1 (Schema ist SQLite-kompatibel)
- GPX-Import für Läufe

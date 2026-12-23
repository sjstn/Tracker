# Intervalle

**Ziel:** Bei Ausdauer-Einheiten mehrere Intervalle selbst einstellen, vorher im Plan oder beim Eintragen, mit „+“ für die nächste Einheit.

## Verhalten
- Eintragen: Auswahl „Am Stück“ / „Intervalle“. Jede Einheit hat Distanz und Zeit, das Tempo steht daneben. „+“ übernimmt die Distanz (bzw. bei Plänen nach Zeit die Zeit) der letzten Einheit. Eine Pause für alle, optional.
- Gesamt = Summe der Einheiten, ohne Pausen und Einlaufen. Unvollständige Einheiten werden nach Rückfrage weggelassen.
- Planen: Ziel „Intervalle“ mit Einheiten nach Distanz oder Zeit. Startseite zeigt „6 × 800 m, 2:00 Pause“ und „Intervalle starten“.
- Zwischenstand neuer Intervall-Einträge liegt in localStorage, je Termin (14 Tage, ohne Termin bis zum nächsten Tag); er wird beim Speichern gelöscht.
- Vergleich mit dem letzten Mal und Verlaufskurve trennen Intervalle von Einheiten am Stück.
- Keine automatische Steigerung, keine Stoppuhr (die Garmin misst).

## Ansätze
- **Gewählt:** Liste direkt am Eintrag (`Run.intervals`), Summe in `km`/`seconds`. Statistik, Verlauf und Sicherung laufen unverändert weiter.
- Eigene Tabelle je Einheit: nur nötig, wenn man über Einheiten suchen will.
- Stoppuhr in der App: deutlich mehr Arbeit, iPhone müsste offen bleiben.

## Daten (Dexie v4, nur Standardwerte)
- `Run.intervals: {km, seconds}[] | null`, `Run.pauseSeconds: number | null`
- `RunPlan.targetKind` + `"intervals"`, `RunPlan.intervals: {km|null, seconds|null}[] | null`, `RunPlan.pauseSeconds`

# Einstieg nach Fokus: Nur Gym, nur Cardio, Hybrid

**Warum:** Der Ersteinstieg (Assistent und Einführung) ist heute auf Kraft plus Laufen zugeschnitten. Wer nur Ausdauer macht, klickt sich durch Gewichtsregeln und Übungs-Karten, die ihn nicht betreffen. Wer nur ins Gym geht, wird nach Laufzielen gefragt.

**Entscheidung (mit dem Nutzer abgestimmt):** Gleich nach „Willkommen“ fragt der Assistent „Was trainierst du?“ mit drei Karten: Nur Gym, Nur Cardio, Hybrid. Die Antwort passt den ganzen Ersteinstieg an, die übrige App bleibt unverändert.

| | Nur Gym | Nur Cardio | Hybrid |
|---|---|---|---|
| Schritte | Über dich, Regeln, Vorlage, Woche | Über dich (+ Max-HF), Vorlage, Woche, Ausdauer-Ziele | Über dich (+ Max-HF), Regeln, Vorlage, Woche, Ausdauer-Ziele |
| Vorlagen | Push/Pull/Beine, Ganzkörper 3×, Leer | Nur Laufen, Laufen + Rad, Leer | Hybrid, Ganzkörper + Laufen, Leer |
| Woche anpassen | nur Krafttraining | nur Ausdauer | beides |
| Einführung | Plan anlegen, Übungen, Reihenfolge, Woche | Ausdauer-Art, Eintragen mit Puls, Zonen & Steigerung, Woche | Plan anlegen, Übungen, Ausdauer-Art, Reihenfolge, Woche |

- Gespeichert als `settings.focus` (`"gym" | "cardio" | "hybrid"`, Standard `"hybrid"`). Bestehende Nutzer haben damit „Hybrid“ und merken nichts.
- „Aktuelle Woche behalten“ bleibt bei jedem Fokus als erste Vorlage, wenn es schon eine Woche gibt.
- Die Einführung über „Ich“ nutzt den gespeicherten Fokus.
- Vorlagen-Arten bekommen sinnvolle Startwerte: „Zone 2“ und „Z2 kurz“ Pulszone 2, „Rad Zone 2“ Rad indoor 45 min Zone 2.

**Nicht-Ziele:** Teile der App ausblenden; Sportart-Auswahl für neu getippte Namen im Assistenten (neue Namen werden „Laufen“, änderbar unter „Pläne“).

**Approaches:** (1) Frage als eigene Seite im Assistenten, die Schritte, Vorlagen und Einführung steuert, gewählt. (2) Frage nur in der Einführung: verworfen, weil der Assistent davor schon die unpassenden Schritte zeigt. (3) Drei getrennte Assistenten: verworfen, zu viel doppelter Code.

## Bauplan (inline, TDD für die Logik)

1. **Logik** in `src/lib/onboarding.ts` mit Tests:
   - `type Focus`, `FOCUS_OPTIONS`
   - `setupSteps(focus)`: Reihenfolge der Schritte
   - `presetsFor(focus)`: Vorlagen je Fokus
   - `tourCardIds(focus)`: Karten der Einführung
   - `refKindsFor(focus)`: Kraft und/oder Ausdauer in „Woche“

   Außerdem:
   - `Settings.focus` mit Standardwert und Prüfung in `getSettings`.
   - `SetupDraft.focus` und `SetupDraft.maxHr`, gespeichert in `completeSetup`; neue Arten bekommen Sportart und Zone aus dem Formular.
   - `RUN_DEFAULTS` um Sportart und Zone ergänzen.
   - `AboutForm.maxHr` (optional) mit Prüfung 120–230.
2. **Assistent:**
   - Neue Seite `StepFocus`.
   - `Setup.tsx` läuft über `setupSteps`, der Fortschritt zählt mit.
   - `StepPreset` bekommt die gefilterten Vorlagen.
   - `StepWeek` zeigt nur die passenden Gruppen und Knöpfe.
   - `StepAbout` zeigt Max-HF außer bei Gym.
   - `StepRuns` heißt „Deine Ausdauer-Ziele“ und zeigt Pace nur beim Laufen.
3. **Einführung:** neue Ausdauer-Karten; `Tour.tsx` wählt die Karten über `tourCardIds(settings.focus)`.
4. Im Browser alle drei Wege durchklicken, Prüfung, pushen.

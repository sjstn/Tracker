# Übersichtlicherer Aufbau

**Warum:** Heute steht zu weit unten, Fortschritt liegt an drei Orten, „Pläne“ und „Ich“ sind zu lang, Kraft und Ausdauer werden verschieden bedient. Vom Nutzer am 23.12.2026 in Auftrag gegeben („alles umsetzen“).

**Ansatz:** Vier Pakete, je ein Branch, aufeinander aufbauend. Verworfen: alles in einem PR (schlecht prüfbar), nur kosmetisch umsortieren (die drei Fortschritts-Orte blieben).
Datenmodell und Sicherungsformat bleiben unverändert.

## 1. Start
- Reihenfolge: Datum, laufendes Training, Heute, Woche, Als Nächstes, Sicherung, Zuletzt.
- „+ Einheit“ neben „Heute“ öffnet: Ausdauer, Kraftplan, freies Training. Zusätzlich zum Plan, dieser ändert sich nicht. Die beiden Knöpfe am Ende von „Was anderes“ entfallen.
- Läuft ein Training, bleibt der Rest des Tages sichtbar. Planänderungen für heute und verpasste Tage sind solange ausgeblendet. Die Leiste „Training läuft“ erscheint auf Start nicht, dort steht die Karte.
- Arbeitssätze heißen überall 1, 2, 3; Aufwärmsätze A.
- Übungskarte im Kraftplan passt auch bei 320 px.

## 2. Fortschritt
- Tab „Fortschritt“ ersetzt „Übungen“ und „Verlauf“: Einheiten | Übungen | Ausdauer. Alte Adressen gelten weiter.
- Einheiten: Filter Alle, Kraft und je vorhandener Sportart; Filter steht in der Adresse und bleibt bei „Zurück“ erhalten. Ausgelassene nur unter Alle.
- Übungen: trainierte zuerst (zuletzt trainierte oben), dann alle weiteren.
- Ausdauer: je Art eine Zeile, dahinter Kurven, Einheiten und Link zum Ziel.

## 3. Pläne
- Woche | Trainings.
- Kraft und Ausdauer als gleiche Zeilen mit Knopf („Start“ bzw. „Eintragen“). Reihenfolge über einen eigenen Modus. Ein „+ Neu“ für beides.
- Ausdauer-Arten speichern von selbst wie Kraftpläne, sobald die Angaben vollständig sind; sonst gilt das bisherige Ziel weiter und es steht da, dass etwas fehlt.

## 4. Ich
- Körpergewicht, Über dich (mit Größe), dann Einstellungen als Unterseiten: Darstellung, Trainingsregeln, Daten und Sicherung; dazu Einrichtung und Einführung.

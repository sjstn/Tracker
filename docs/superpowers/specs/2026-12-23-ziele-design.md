# Ziele

**Ziel:** Konkrete Ziele mit Fortschrittsbalken und Hinweisen, z. B. „5 km unter 25 min“ oder „100 kg Bankdrücken“.

## Arten

- **Kraft:** Übung, Gewicht und Wiederholungen (Standard 1). Stand: schwerster abgehakter Arbeitssatz mit mindestens so vielen Wiederholungen.
- **Zeit:** Sportart, Distanz, Zielzeit. Stand: beste Zeit, hochgerechnet aus Einheiten, die mindestens so lang waren (Toleranz je Sportart). Intervalle zählen nicht.
- **Distanz:** Sportart, Distanz am Stück. Stand: längste Einheit.
- **Körpergewicht:** Zielgewicht. Stand: letzter Eintrag. Die Richtung (ab- oder zunehmen) ergibt sich aus dem Gewicht beim Anlegen.
- Optional ein **Zieldatum**.

## Fortschritt und Hinweise

- Der Balken läuft vom Stand beim Anlegen (`startValue`) bis zum Ziel. Ohne Stand beim Anlegen zeigt er das Verhältnis zum Ziel.
- **Erreicht:** am ersten Tag, an dem der Wert das Ziel trifft. Beim Körpergewicht zählen nur Einträge ab dem Anlegen. Erreichte Ziele stehen unter „Erreicht“.
- **Hinweis:**
  - Was noch fehlt
  - Das Tempo der letzten 4 Wochen mit grober Dauer bis zum Ziel („bei dem Tempo etwa in 8 Wochen“). Ohne Fortschritt kommt ein Tipp je Art.
  - Mit Zieldatum die verbleibenden Wochen und „es wird knapp“, wenn das Tempo nicht reicht.

## Oberfläche

- `#/goals` (unter „Ich“ → „Meine Ziele“): offene Ziele nach Fortschritt, dann erreichte. „Neu“ und Antippen öffnen das Formular, dort lässt sich ein Ziel auch löschen.
- Startseite: Bereich „Ziele“ mit höchstens zwei offenen Zielen, nur wenn es welche gibt.

## Daten

- Neue Tabelle `goals` (Dexie v5), Teil der Sicherung. Ältere Sicherungen ohne Ziele lassen sich weiter einspielen.
- Eine Übung mit Ziel gilt als benutzt und lässt sich nicht löschen.

## Nicht-Ziele

- Keine Wiederholungsziele pro Woche oder Monat. Das deckt der Coach ab.
- Keine Benachrichtigung beim Erreichen.

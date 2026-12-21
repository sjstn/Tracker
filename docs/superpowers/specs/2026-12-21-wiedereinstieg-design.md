# Wiedereinstieg: „Ab heute beginnt der Plan bei …“

## Warum

Nach einer längeren Pause (krank) stand laut Plan Cardio an, gewollt war Push. Mit „Was anderes“ und Verschieben geriet danach die Reihenfolge durcheinander. Gebraucht wird ein einfacher Neustart: Ich sage, mit welcher Einheit ich heute anfange, und der Plan läuft von dort in der gewohnten Reihenfolge weiter.

## Ziele

- Mit einem Tipp festlegen: Heute beginnt der Plan bei Einheit X der Musterwoche.
- Ab morgen folgt die Musterwoche in ihrer Reihenfolge ab X, Ruhetage inklusive.
- Offene Termine aus vergangenen Tagen gelten danach als ausgelassen, damit der Hinweis „nicht eingetragen“ verschwindet.
- Die Funktion ist dort zu finden, wo man nach einer Pause landet.

## Nicht-Ziele

- Modus „Feste Woche“: Dort hängen Einheiten an Wochentagen, ein Neustart passt nicht dazu. Die Funktion wird in diesem Modus nicht angezeigt.
- Die Musterwoche selbst wird nicht verändert.
- Kein Neustart an einem anderen Tag als heute.

## Anti-Ziele

- Erledigte oder bereits ausgelassene Termine dürfen sich nicht ändern.
- Ein Neustart darf nicht schwerer rückgängig zu machen sein als andere Plan-Änderungen.

## Ansätze

1. **Eigener Knopf „Neu einsteigen“ mit Auswahlblatt (gewählt).** Gut auffindbar, genau für die Situation nach einer Pause.
2. Dritte Wahl unter „Was anderes“ („Plan ab hier neu starten“). Weniger neue Oberfläche, aber nach einer Pause schwer zu finden.

Gewählt: Ansatz 1.

## Verhalten

**Einstieg:**
- Im Hinweis auf offene Termine aus den letzten Tagen gibt es einen dritten Knopf „Neu einsteigen“, neben „Verschieben“ und „Ausgelassen“.
- Auf dem Bildschirm „Woche ändern“ steht oben der Knopf „Neu einsteigen“.

**Blatt „Womit fängst du heute an?“:**
- Die Trainingstage der Musterwoche erscheinen in ihrer Reihenfolge. Ruhetage sind nicht wählbar.
- Jeder Eintrag zeigt den Namen der Einheit bzw. der Einheiten des Tags, zum Beispiel „Push“ oder „Push + Lauf“.
- Darunter steht „danach: …“, die nächste Einheit nach diesem Tag (z. B. „danach: Pause, dann Pull“). So lassen sich auch zwei Push-Tage auseinanderhalten.
- Ein Tipp führt den Neustart aus. Danach erscheint die Meldung „Plan startet heute bei Push“ mit „Rückgängig“, wie bei den anderen Plan-Änderungen.

**Regel (reine Funktion in `src/lib/schedule.ts`, mit Tests):**
- Alle vergangenen Tage: Offene Termine werden „ausgelassen“.
- Heute: Erledigte und ausgelassene Termine bleiben. Die offenen Termine werden durch die des gewählten Musterwochentags ersetzt, und der Tag bekommt dessen `seq`.
- Ab morgen wird der Vorrat mit `rebuildFrom` neu aufgebaut. Fortlaufend zählt `seq` von dort weiter.
- Läuft heute gerade ein Training zu einem geplanten Termin, ist der Knopf nicht erreichbar: Die Startseite zeigt dann „Training läuft“. Auf „Woche ändern“ ist der Knopf in dem Fall deaktiviert.

## Dem Bauenden überlassen

- Genaue Texte und Gestaltung des Blatts, im Stil der vorhandenen Blätter (`Sheet`).
- Wie die „danach“-Zeile bei mehreren Ruhetagen in Folge formuliert wird.

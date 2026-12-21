# Startseite: durch die Wochen blättern

## Warum

Die Startseite zeigt fest „Diese Woche“. Ich möchte sehen, was ich letzte Woche gemacht habe, und vorausschauen, was nächste Woche ansteht, um sie zu planen.

## Ziele

- Den Wochenstreifen auf der Startseite seitlich wischen, eine Woche pro Raster.
- Zurück bis zur Woche des ersten Eintrags (Training, Lauf oder Plan-Tag).
- Vor bis zur nächsten Woche.
- Die Kennzahlen darunter (Einheiten, bewegt, gelaufen) gelten für die gezeigte Woche.
- Aus der nächsten Woche direkt zum Umplanen dieser Woche kommen.

## Nicht-Ziele

- Nicht weiter als eine Woche nach vorne: Der Plan wird nur 14 Tage im Voraus angelegt (`HORIZON_DAYS`). Die nächste Woche liegt immer vollständig darin.
- Der Bereich „Heute“, „Als Nächstes“ und „Zuletzt“ unter dem Streifen bleibt unverändert und bezieht sich immer auf heute.
- Keine Bearbeitung direkt im Streifen.

## Anti-Ziele

- Senkrechtes Scrollen der Startseite und „Ziehen zum Aktualisieren“ dürfen nicht mit dem seitlichen Wischen kollidieren.
- Beim Öffnen der App muss immer „Diese Woche“ zu sehen sein.

## Ansätze

1. **Wischen mit einrastenden Seiten, dazu ‹ ›-Pfeile (gewählt).** Fühlt sich auf dem iPhone natürlich an. Die Pfeile machen es auffindbar und am Mac bedienbar.
2. Nur Pfeile. Einfacher, aber auf dem Telefon weniger natürlich.

Gewählt: Ansatz 1.

## Verhalten

**Überschrift:** Sie wechselt mit der gezeigten Woche:
- „Letzte Woche“, „Diese Woche“, „Nächste Woche“
- sonst der Zeitraum, z. B. „1.–7. Dez.“
- Die Zeile darüber mit Begrüßung und heutigem Datum bleibt.

**Streifen:**
- Gleiche Tageszellen wie heute: Markierungen für geplant, erledigt und ausgelassen, Trainings ohne Plan.
- „Heute“ ist nur in der aktuellen Woche hervorgehoben.
- Vergangene Wochen zeigen, was stattgefunden hat. Die nächste Woche zeigt, was geplant ist.
- Seitliches Wischen nutzt natives Scroll-Snap, eine Seite je Woche.
- Die Pfeile ‹ › sitzen neben der Überschrift und sind am jeweiligen Ende deaktiviert.

**Kennzahlen:** Einheiten, Tonnen und km für die gezeigte Woche (Montag bis Sonntag).

**Nächste Woche umplanen:**
- Ist die nächste Woche zu sehen, steht unter dem Streifen ein Link „Nächste Woche ändern“. Er öffnet „Woche ändern“ und springt dort zur nächsten Woche.
- „Woche ändern“ zeigt künftig die Tage von heute bis zum Sonntag der nächsten Woche, mit Zwischenüberschriften „Diese Woche“ und „Nächste Woche“. Bisher waren es nur 7 Tage ab heute.
- Verschieben über die Wochengrenze funktioniert damit ebenfalls.

## Dem Bauenden überlassen

- Wie die Daten mehrerer Wochen geladen werden (eine Abfrage über den ganzen Zeitraum oder je Seite).
- Abstände, Pfeil-Gestaltung und Animation, im Stil der vorhandenen Karten.
- Bedienbarkeit für Screenreader: Die Seiten werden als Gruppe mit Wochenbezeichnung beschriftet.

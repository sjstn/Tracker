# Trainings-Kalender

**Ziel:** Auf einen Blick sehen, wie regelmäßig trainiert wird. Dazu ein Jahr als Kästchen wie bei GitHub und Serien, die zum Dranbleiben motivieren.

## Verhalten

- Neuer Unterreiter **„Kalender“** im Tab Fortschritt (Einheiten · Kalender · Übungen · Ausdauer).
- **Kästchen:**
  - Die letzten 52 Wochen. Eine Spalte ist eine Woche (Mo oben, So unten), Monatsnamen stehen darüber.
  - Der Streifen ist seitlich wischbar und steht beim Öffnen am rechten Ende, also bei der aktuellen Woche.
  - Farbe je Tag: Kraft (Akzentfarbe), Ausdauer (Gelb), beides (halb/halb), nichts (grau). Heute hat einen Rahmen, Tage in der Zukunft bleiben leer.
- **Tag antippen:** Darunter erscheinen die Einträge dieses Tages wie in der Liste „Einheiten“. Von dort geht es zum Training bzw. zur Einheit.
- **Serien** (Kalenderwochen Mo–So):
  - **Aktive Wochen in Folge:** Wochen mit mindestens einem Training oder einer Ausdauer-Einheit. Dazu die längste Serie.
  - **Wochen im Ziel in Folge:** Wochen, in denen die Ausdauer-Minuten und die Mindestzahl an Krafteinheiten aus dem Coach erreicht sind. Dazu die längste Serie. Es gelten die Richtwerte, die heute eingestellt sind.
  - Die laufende Woche zählt mit, sobald sie die Bedingung erfüllt. Solange sie das noch nicht tut, bricht sie die Serie nicht.
- **Dieser Monat:**
  - Trainingstage
  - Plan erledigt „X von Y“: erledigte Termine gegenüber allen Terminen bis gestern (erledigt, ausgelassen, vergessen). Wird nur gezeigt, wenn es Termine gab.

## Nicht-Ziele

- Keine Benachrichtigungen und keine Abzeichen.
- Keine Tagesserien. Ruhetage gehören zum Training, deshalb zählen ganze Wochen.
- Keine Intensitätsstufen je Tag (Minuten, Tonnage). Die Farbe zeigt nur die Art.

## Umsetzung

- Reine Funktionen in `src/lib/calendar.ts`: Tage nach Art, Wochen-Montage, Serien, Planquote. Für die Wochen im Ziel nutzt sie `actualWeek` und `coachTargets` aus dem Coach.
- Bildschirm `src/screens/Calendar.tsx`, Route `#/calendar` (optional `?day=`).
- Keine neuen Daten, kein Dexie-Upgrade.

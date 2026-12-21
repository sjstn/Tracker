# Ausdauer: Rad und Schwimmen neben Laufen, mit Pulszonen

## Warum

Neben Krafttraining und Laufen wird Rad gefahren (indoor im Gym und draußen) und geschwommen. Das soll genauso in Plan, Eintragen und Verlauf erscheinen wie Läufe. Trainiert wird teils gezielt in Pulszonen, vor allem Zone 2, teils wird einfach gefahren oder geschwommen. Beim Rad gibt es noch kein festes Trainingskonzept (Anfänger). Fortschritt soll sichtbar werden: Was habe ich letztes Mal geschafft, bin ich schneller oder bei gleichem Tempo mit weniger Puls unterwegs?

Der Puls wird mit einer Garmin Forerunner 265 gemessen. Die Werte (Zeit, Distanz, Durchschnittspuls) werden von Hand übertragen.

## Ziele

- Vier Sportarten für Ausdauer: **Laufen**, **Rad indoor**, **Rad outdoor**, **Schwimmen**.
- Beim Schwimmen wählbarer **Stil**: Kraul, Brust, Rücken, Delfin, gemischt.
- Planbare **Ausdauer-Arten** (bisher „Laufarten“) mit Sportart, optionalem Ziel und optionaler **Pulszone** (1–5).
- Eintragen: **Zeit und Distanz (beide Pflicht, auch indoor)**, **Durchschnittspuls optional**, Notiz.
  - Schwimmen: Distanz wahlweise in Metern oder als **Bahnen × Bahnlänge** (25 m oder 50 m).
- **Tempo je Sportart in der üblichen Form:** Laufen min/km, Rad km/h, Schwimmen min/100 m.
- **Pulszonen** aus der maximalen Herzfrequenz:
  - Profilfeld „Max. Herzfrequenz“. Ist es leer: 220 − Alter, sofern das Alter bekannt ist.
- **Zoneninfo vor dem Start:** Bei einer Einheit mit Zone steht der Pulsbereich sichtbar da, z. B. „Zone 2: 115–135 Schläge/min“.
- **Zonen-Check nach dem Eintragen:** Durchschnittspuls in der Zone ✓, darüber „zu hoch“, darunter „unter der Zone“.
- **Vergleich mit dem letzten Mal** derselben Art: Distanz, Zeit, Tempo, Durchschnittspuls und die Veränderung dazu.
- Bestehende Läufe und Laufarten bleiben vollständig erhalten und werden zu Sportart „Laufen“.

## Nicht-Ziele

- Keine Verbindung zu Garmin, Strava oder Apple Health. Die App bleibt ohne Server (siehe Projektnotiz „Tracker bleibt lokal“). Ein späterer `.fit`-Datei-Import ist denkbar, aber nicht Teil davon.
- Kein Watt, keine Trittfrequenz, keine Höhenmeter, keine Kalorien, kein Freiwasser.
- Keine Intervall-Struktur innerhalb einer Einheit.
- Keine Zeitreihen oder Diagramme pro Sportart. Der Vergleich mit dem letzten Mal reicht vorerst.
- Keine eigenen Zonenmodelle (Herzfrequenzreserve, Laktatschwelle). Nur % der Max-HF.
- Kein Trainingscoach mit Wochenminuten-Zielen oder Verteilungs-Empfehlungen. Der kommt später als eigener Schritt; vorerst reicht die einstellbare Steigerung je Art.

## Anti-Ziele

- Bestehende Daten (Läufe, Laufarten, Wochenplan, Sicherungen) dürfen nicht verloren gehen oder unbrauchbar werden.
- Eintragen darf nicht umständlicher werden als heute: Für einen Lauf bleiben es Distanz, Zeit, fertig.
- Kraft-Teile der App bleiben unberührt.

## Ansätze

1. **„Lauf“ zu „Ausdauer“ verallgemeinern (gewählt).** Eine Tabelle für Einheiten und eine für Arten bekommen ein Feld „Sportart“. Eintragen, Verlauf, Wochenplan und Startseite gibt es nur einmal.
2. Eigene Tabellen und Bildschirme je Sportart. Verworfen: Eintragen, Verlauf, Wochenplan und Startseite würden mehrfach gebaut und müssten auseinandergehalten werden.

## Entscheidungen

**Datenmodell** (Tabellen `runs` und `runPlans` bleiben, ebenso `TrainingRef.kind = "runPlan"`, damit Wochenplan und Sicherungen weiter passen):
- `Sport = "run" | "bike_indoor" | "bike_outdoor" | "swim"`
- `SwimStyle = "freestyle" | "breaststroke" | "backstroke" | "butterfly" | "mixed"`
- `Run` (Einheit) bekommt:
  - `sport: Sport`
  - `avgHr: number | null`
  - `swimStyle: SwimStyle | null`
  - `poolLength: 25 | 50 | null` und `laps: number | null`, nur wenn über Bahnen eingetragen
  - Die Distanz bleibt in `km` gespeichert, Schwimmen also z. B. 1,5.
- `RunPlan` (Art) bekommt:
  - `sport: Sport`
  - `swimStyle: SwimStyle | null`
  - `hrZone: 1 | 2 | 3 | 4 | 5 | null`
  - `targetKind` erweitert um `"none"` (einfach machen)
  - Der Pace-Bereich (`paceMin` / `paceMax`) gilt nur für Laufen und bleibt dort optional.
- `Settings` bekommt `maxHr: number | null`.
- Dexie-Version 3 mit Upgrade:
  - Alle vorhandenen `runs` und `runPlans` bekommen `sport: "run"`, die neuen Felder `null`.
  - Ältere Sicherungen ohne `sport` werden beim Einspielen genauso ergänzt.

**Zonen** (wie Garmin-Standard, % der Max-HF, gerundet auf ganze Schläge):
- Z1 50–60 %, Z2 60–70 %, Z3 70–80 %, Z4 80–90 %, Z5 90–100 %.
- Ohne Max-HF und ohne Alter zeigt die App keine Zahlen, sondern den Hinweis „Trag im Profil dein Alter oder deine Max-HF ein, dann siehst du deine Zonen.“
- Zonen-Check: Durchschnittspuls ≥ Untergrenze und ≤ Obergrenze heißt „in Zone X ✓“, darüber „zu hoch“, darunter „unter der Zone“.

**Wo die Zoneninfo vor dem Start steht:**
- auf der „Heute“-Karte einer geplanten Einheit mit Zone, unter dem Ziel, z. B. „45 min · Zone 2: 115–135“
- oben im Eintragen-Formular dieser Einheit

**Vergleich mit dem letzten Mal:**
- „Letztes Mal“ ist die jüngste frühere Einheit derselben Ausdauer-Art (`runPlanId`). Ohne Art: derselben Sportart ohne Art. Beim Schwimmen zusätzlich derselbe Stil.
- Im Formular erscheint der Vergleich, sobald Distanz und Zeit eingetragen sind. Er bleibt auch beim Bearbeiten einer gespeicherten Einheit sichtbar.
- Angezeigt werden: Datum, Distanz, Zeit, Tempo und, wenn vorhanden, der Ø-Puls des letzten Mals. Dazu die Veränderung beim Tempo (z. B. „+0,8 km/h“ oder „−0:12 /km“) und beim Puls (z. B. „−6 Schläge“). Die Formulierung ist neutral: schneller oder langsamer, mehr oder weniger Puls.

**Eintragen-Formular:**
- **Kopf:** Sportart-Wahl als Segmente (Laufen, Rad indoor, Rad outdoor, Schwimmen). Kommt der Eintrag aus einer geplanten Art, ist die Sportart vorbelegt.
- **Schwimmen:** zusätzlich Stil und ein Umschalter „Meter / Bahnen“. Bei Bahnen gibt es die Bahnlänge 25 oder 50 m (zuletzt genutzte vorbelegt) und die Anzahl Bahnen. Die Meter werden live angezeigt.
- **Felder:** Distanz (km, beim Schwimmen m), Zeit (h:m:s wie heute), Ø-Puls (optional), Notiz.

**Ausdauer-Arten unter „Pläne“:**
- Der Abschnitt „Laufen“ wird zu „Ausdauer“. Eine neue Art fragt zuerst die Sportart ab.
- Der Bearbeiten-Bildschirm hat: Sportart, Stil (nur Schwimmen), Ziel (Dauer / Distanz / keins), Pulszone (keine / 1–5), Pace-Bereich (nur Laufen).

**Profil:** Feld „Max. Herzfrequenz“, dazu eine Tabelle der fünf Zonen mit Schlägen. Steht kein eigener Wert drin, sagt die Tabelle „geschätzt aus deinem Alter (220 − Alter)“.

**Startseite und Verlauf:**
- In den Wochenkennzahlen wird „gelaufen“ (km) zu **„Ausdauer“ mit der Gesamtzeit der Woche** (z. B. „2:15 h“). Kilometer aus verschiedenen Sportarten sind nicht vergleichbar, 1,5 km Schwimmen ist etwas anderes als 20 km Rad. (Eigene Entscheidung, siehe unten.)
- Im Verlauf hat jeder Eintrag als Titel seine Sportart, z. B. „Rad indoor, 18,2 km“ oder „Schwimmen (Kraul), 1.500 m“. Darunter stehen Zeit, Tempo und, wenn vorhanden, der Ø-Puls.

**Bestehende Stellen:** Texte wie „Lauf eintragen“, „Laufart“ usw. werden zu „Ausdauer eintragen“ / „Ausdauer-Art“, wo sie alle Sportarten meinen. Steht eine bestimmte Einheit dahinter, nennen sie deren Sportart. Betroffen sind auch Einrichtungsassistent (`StepRuns`) und Einführung (`Tour`).

**Zone bleibt am Eintrag hängen:**
- Beim Speichern merkt sich die Einheit die Zone und deren Grenzen: `hrZone`, `hrZoneMin`, `hrZoneMax`, jeweils `number | null`.
- Spätere Änderungen an Art, Max-HF oder Alter ändern alte Ergebnisse nicht.
- Für ältere Einträge und alte Sicherungen werden alle drei Felder auf `null` gesetzt.
- Der Zonen-Check steht im Formular und im Verlauf beim Eintrag, z. B. „Ø 128 · Zone 2 ✓“.

**Sportart und Art:**
- Die Sportart einer Ausdauer-Art lässt sich ändern.
- „Letztes Mal“ vergleicht nur Einheiten derselben Art **und** derselben Sportart, damit sich km/h und min/km nie vermischen.
- Kommt ein Eintrag aus einer geplanten Art, steht die Sportart fest und ist im Formular nicht umschaltbar.

**Freier Eintrag** (nicht aus dem Plan):
- Die Sportart ist mit der zuletzt eingetragenen vorbelegt, beim allerersten Mal mit Laufen.
- Optional lässt sich eine **Art** wählen, gefiltert nach Sportart, z. B. „Rad Zone 2“. Dann gelten deren Zone, Zoneninfo und der Vergleich mit dieser Art.
- Ohne Art gibt es keine Zone, und verglichen wird mit derselben Sportart ohne Art.

**Schwimmstil:**
- Bei einer Art bedeutet „kein Stil“: Der Stil wird beim Eintragen gewählt.
- Am Eintrag ist der Stil beim Schwimmen Pflicht. Er ist mit dem Stil der Art vorbelegt, sonst mit dem zuletzt genutzten, und lässt sich ändern.
- Der Vergleich nutzt zusätzlich denselben Stil.

**Distanzziele und Toleranz:**
- Schwimmziele werden in Metern eingegeben und angezeigt, gespeichert in km.
- Toleranz beim Ziel-Check: Laufen 0,1 km, Rad 0,2 km, Schwimmen 25 m.
- Bei Dauerzielen bleibt die Toleranz von 60 s.

**Steigerung je Ausdauer-Art** (wie die Gewichtsvorschläge im Gym, Ziel: allgemeine Fitness):
- Eine Art mit Ziel (Dauer oder Distanz) kann eine Steigerung haben: **fest** (z. B. +5 min oder +0,5 km bzw. +100 m beim Schwimmen) oder **in Prozent** (z. B. +10 %). Standard ist keine Steigerung.
- Felder an `RunPlan`: `incrementType: "fixed" | "percent" | null` und `incrementValue: number | null`, in der Einheit des Ziels.
- Regel: War die letzte Einheit dieser Art im Ziel und, falls die Art eine Zone hat, im Zonen-Check nicht „zu hoch“, schlägt die App fürs nächste Mal Ziel + Steigerung vor. Sonst bleibt der Vorschlag beim bisherigen Ziel.
- Dauer wird auf ganze Minuten gerundet, Distanz auf 0,1 km bzw. beim Schwimmen auf 25 m.
- Wird der Vorschlag erreicht, gilt er künftig als neues Ziel der Art. Das gespeicherte Ziel wird beim Speichern der Einheit hochgesetzt, damit Plan, „Heute“-Karte und Zoneninfo die aktuelle Zahl zeigen.
- Der Vorschlag steht auf der „Heute“-Karte und im Formular, z. B. „Heute: 50 min (letztes Mal 45 min geschafft)“.

## Eigene Entscheidungen (zum Prüfen)

- Zone und Grenzen werden am Eintrag gespeichert, alte Ergebnisse bleiben stabil.
- Freier Eintrag: Sportart vorbelegt mit der zuletzt genutzten, Art optional wählbar.
- Sportart einer Art änderbar, Vergleich filtert zusätzlich nach Sportart.
- Toleranzen: Rad 0,2 km, Schwimmen 25 m.

- Wochenkennzahl „Ausdauer“ als Zeit statt km.
- Stile: Kraul, Brust, Rücken, Delfin, gemischt.
- „Letztes Mal“ bezieht sich vorrangig auf dieselbe Art, nicht nur dieselbe Sportart.
- Interne Namen (`runs`, `runPlans`, `runPlan`) bleiben aus Kompatibilitätsgründen, nur die Oberfläche spricht von „Ausdauer“.

## Dem Bauenden überlassen

- Darstellung und Farben der Sportarten (Marker, Icons), im Stil der vorhandenen Marker.
- Genaue Texte außerhalb der oben genannten.
- Aufteilung von `RunForm` und `RunPlanEdit` in Unterkomponenten.

# Garmin-Import (.fit)

**Ziel:** Ausdauer-Einheiten aus Garmin-Dateien übernehmen statt abtippen, einzeln oder viele auf einmal. Dabei soll die App erkennen, was es war (Zone-2-Lauf, Tempolauf, Intervalle), und die Einheit der passenden Ausdauer-Art zuordnen.

## Ablauf

1. **Dateien wählen** (`#/import`): .fit-Dateien, mehrere gleichzeitig, ZIP-Dateien (auch ZIP in ZIP wie in Garmins Datenexport). Zu finden unter Fortschritt → Ausdauer, beim Eintragen oben rechts („Garmin-Datei“) und unter Ich → Daten und Sicherung.
2. **Lesen** mit Garmins FIT-SDK (`@garmin/fitsdk`). Das SDK wird erst hier geladen. Übersprungen werden Dateien ohne Aktivität (Schlaf, Tagesdaten), Krafttraining, Gehen und Wandern, Multisport und kaputte Dateien. Die Gründe stehen in der Vorschau.
3. **Vorschau** je Aktivität:
   - Sportart, Distanz, Zeit, Ø-Puls und was erkannt wurde
   - die zugeordnete Art (änderbar) und ob ein geplanter Termin erledigt wird
   - die Aktion: Importieren, Ergänzen oder Weglassen
4. **Importieren**, älteste zuerst.

## Erkennung

- **Sportart:**
  - running → Laufen (auch Laufband)
  - cycling → Rad outdoor; indoorCycling, spin und virtuell → Rad indoor
  - swimming → Schwimmen
- **Schwimmen:** Distanz und Zeit nur aus den aktiven Bahnen, Pausen am Rand zählen nicht. Die Bahnlänge (25/50 m) kommt aus der Datei. Der Stil ist der häufigste der Bahnen, unter 80 % „gemischt“.
- **Zeit in Zonen** (`Run.zoneSeconds`): aus der Pulskurve mit den Zonen der App (% der Max-HF). Ein Messpunkt gilt bis zum nächsten, höchstens 10 s.
- **Zone der Einheit:** zeitgewichteter Median des Pulses ohne die ersten 3 Minuten, weil der Puls erst ansteigen muss. Ein lockerer Lauf mit kurzem Antritt bleibt so Zone 2.
- **Intervalle:**
  - Strukturierte Trainings der Uhr: Runden mit Intensität „active/interval“ sind Arbeit, „rest/recovery“ Pause.
  - Manuelle Runden: Die größte Lücke im Tempo (mindestens 20 %) trennt schnelle von langsamen Runden, und sie müssen sich abwechseln. Gleichmäßige Auto-Runden gelten nicht als Intervalle.
  - Gespeichert wird wie beim Eintragen von Hand: Distanz und Zeit sind die Summe der Arbeitsrunden.
- **Art zuordnen** (gleiche Sportart):
  1. Intervalle → Art mit Ziel „Intervalle“
  2. sonst die Art mit der erkannten Zone
  3. sonst eine Art ohne Zone
  4. sonst keine Art
  - Bei mehreren passenden Arten gewinnt die, die an dem Tag geplant ist. Ihr offener Termin wird erledigt.
  - Passt die Einheit nicht zur geplanten Art, zeigt die Vorschau „Geplant war …“.
- **Doppelte:**
  - Gleiche Datei (Startzeit + Seriennummer, `Run.fitKey`) → „Schon importiert“, wird nicht angelegt.
  - Von Hand eingetragen (gleicher Tag, gleiche Sportart, Dauer ±15 % bzw. 3 min) → Standard „Ergänzen“: Puls, Zonen und genaue Werte kommen in den vorhandenen Eintrag. Notiz, Art und Termin bleiben.
- **Steigerung der Art** nur durch Einheiten der letzten 7 Tage, damit ein Import alter Läufe die Ziele nicht hochtreibt.

## Coach

Einheiten mit `zoneSeconds` werden für locker/hart genau nach Zeit in den Zonen aufgeteilt statt ganz nach dem Durchschnittspuls.

## Grenzen

- Ohne Alter oder Max-HF gibt es keine Zonen. Die Vorschau weist darauf hin.
- Sehr große Gesamtexporte von Garmin werden komplett in den Speicher geladen und können auf dem iPhone zu groß sein. Dann ZIP-Dateien einzeln oder in Teilen wählen.
- Keine automatische Verbindung zu Garmin Connect, die App bleibt ohne Server.

## Garmin-Sync über Cloudflare Worker (Nachtrag)

Der Nutzer hat ausdrücklich gewollt, dass die App für den täglichen Abgleich einen kleinen, kostenlosen Vermittler bekommt. Er speichert nichts. Bisher galt „ohne Server“, das ist die einzige Ausnahme davon.

- **Worker** (`worker/`): `GET /activities?since=` und `GET /activity/<id>` gegen die Garmin Connect Personal API. Weitere Pfade gibt es nicht.
  - Der Garmin-Schlüssel liegt als Secret bei Cloudflare.
  - Zugriff nur mit dem Sync-Schlüssel (256 Bit, Vergleich in konstanter Zeit) und nur von `ALLOWED_ORIGIN`.
  - Keine Logs, kein Speicher, `no-store`. Garmins Fehlertexte werden nicht weitergereicht.
  - Free-Plan ohne Zahlungsmittel, also keine Kosten.
- **App:**
  - Adresse und Sync-Schlüssel liegen in localStorage und damit nicht in Sicherungen.
  - Die Startseite fragt höchstens stündlich nach neuen Ausdauer-Aktivitäten (seit „Aktivitäten ab“, höchstens 60 Tage zurück) und zeigt dann „N neue Einheiten von Garmin“.
  - Der Import lädt die Dateien über den Worker und läuft durch dieselbe Vorschau wie der Datei-Import.
  - Nach dem Speichern werden die Kennungen als gesehen gemerkt.
- **Einrichtung:** `worker/README.md`.

# Garmin-Sync (Cloudflare Worker)

Holt deine Aktivitäten aus der **Garmin Connect Personal API** und reicht sie an die Tracker-App durch. Die App zeigt dann auf der Startseite „3 neue Einheiten von Garmin“ an, und ein Tipp importiert sie mit Zonen- und Intervall-Erkennung.

## Kosten: keine

- Cloudflare Workers **Free-Plan**: 100.000 Anfragen pro Tag. Ein Sync braucht 1 Anfrage plus 1 je neue Aktivität. „Alle Aktivitäten holen“ braucht 1 Anfrage je 100 Aktivitäten in der Liste plus 1 je Download, auch bei mehreren Jahren nur wenige tausend.
- Hinterlege bei Cloudflare **kein Zahlungsmittel** und buche keinen „Workers Paid“-Plan. Dann kann nichts berechnet werden. Im schlimmsten Fall antwortet der Worker bis zum nächsten Tag mit einem Fehler.
- Der Worker nutzt keinen kostenpflichtigen Dienst: kein KV, keine Datenbank, kein Cron.
- Die Garmin Personal API ist für die eigene, nicht kommerzielle Nutzung gedacht.

## Sicherheit

- **Garmin-Schlüssel** nur als verschlüsseltes Secret bei Cloudflare (`GARMIN_API_KEY`). Er steht nie im Code, im Repo oder in der App.
- **Sync-Schlüssel** (`SYNC_TOKEN`, 256 Bit zufällig): Ohne ihn antwortet der Worker mit 401 und fragt Garmin gar nicht erst. Der Vergleich läuft in konstanter Zeit, und ein Schlüssel unter 32 Zeichen hält den Worker ganz zu.
- **Nur deine App-Adresse** (`ALLOWED_ORIGIN`) darf den Worker aus einem Browser aufrufen. Andere Webseiten bekommen 403.
- **Nur zwei feste Abfragen:** Liste deiner Aktivitäten (nur Kennung, Start, Art, Dauer, Distanz) und die Originaldatei einer Aktivität. Der Worker ist kein offener Durchgang zu Garmin.
- **Nichts wird gespeichert:**
  - kein Speicher und keine Logs (`observability.enabled = false`)
  - `Cache-Control: no-store`
  - Der Garmin-Zugang (gilt 24 h) liegt nur im Arbeitsspeicher.
- **Fehler** werden nur als Code gemeldet, Garmins Antworttext wird nie weitergegeben.
- **Auf dem iPhone** liegen Adresse und Sync-Schlüssel nur im Speicher dieser App, nicht in der Datenbank und nicht in Sicherungsdateien.
- **Verbindung:** HTTPS. Cloudflare leitet die Daten dabei weiter wie jeder HTTPS-Dienst, speichert sie aber nicht.

**Wenn etwas verloren geht:**
- **iPhone verloren:** einen neuen Sync-Schlüssel setzen (Schritt 4), dann ist der alte wertlos.
- **Garmin-Key verdächtig:** in Garmin Connect löschen und einen neuen erstellen (Schritt 1).

## Einrichten (einmalig, etwa 10 Minuten, auf dem Mac)

1. **Garmin-Schlüssel erstellen:** [Garmin Connect → Einstellungen → Personal API Token](https://connect.garmin.com/app/settings/personalApiToken). Wähle die längste Laufzeit (1 Jahr) und kopiere den Schlüssel. Er wird nur einmal angezeigt.
2. **Cloudflare-Konto** anlegen auf [dash.cloudflare.com](https://dash.cloudflare.com), kostenlos und ohne Zahlungsmittel.
3. **Anmelden** im Ordner `worker/`:
   ```bash
   cd worker
   npx wrangler login
   ```
4. **Secrets setzen.** Den Sync-Schlüssel erzeugst du so:
   ```bash
   openssl rand -base64 32 | tr '+/' '-_' | tr -d '='   # Ausgabe kopieren
   npx wrangler secret put SYNC_TOKEN                    # einfügen
   npx wrangler secret put GARMIN_API_KEY                # Garmin-Schlüssel aus Schritt 1 einfügen
   ```
5. **Prüfen** in `wrangler.toml`: `ALLOWED_ORIGIN` muss die Adresse deiner App sein, ohne Pfad, z. B. `https://name.github.io`.
6. **Veröffentlichen:**
   ```bash
   npx wrangler deploy
   ```
   Am Ende steht die Adresse, z. B. `https://tracker-garmin-sync.name.workers.dev`.
7. **In der App:** Ich → Garmin-Sync → Adresse und Sync-Schlüssel eintragen → „Verbinden“. Den Schlüssel kannst du auf dem Mac kopieren und auf dem iPhone einfügen (gleiche Apple-ID, Handoff).

## Nach einem Update des Workers

Ändert sich `worker/src/index.ts` (zum Beispiel für „Alle Aktivitäten holen“), im Ordner `worker/` einmal `npx wrangler deploy` ausführen. Die Secrets bleiben erhalten. Meldet die App „Der Worker kann noch nicht blättern“, fehlt genau dieser Schritt.

## Einmal im Jahr

Der Garmin-Schlüssel läuft ab. Die App meldet dann „Garmin lehnt den Schlüssel ab“. Erstelle in Garmin Connect einen neuen Schlüssel und setze ihn mit `npx wrangler secret put GARMIN_API_KEY`. In der App musst du dafür nichts ändern.

## Entfernen

`npx wrangler delete` im Ordner `worker/` und in der App „Trennen“.

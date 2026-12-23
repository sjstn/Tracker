import { useEffect, useRef } from "react";
import { CHECK_EVERY_MS, checkGarmin, GarminSyncError, setGarminError } from "../lib/garminSync";
import { navigate } from "../lib/router";
import { Button, Card } from "./ui";
import { useGarmin } from "./useGarmin";

/** Startseite: holt höchstens stündlich die Liste neuer Garmin-Aktivitäten und bietet sie zum Import an. */
export function GarminCard() {
  const { config } = useGarmin();
  const started = useRef(false);
  useEffect(() => {
    if (!config || started.current) return;
    if (config.lastCheck && Date.now() - config.lastCheck < CHECK_EVERY_MS) return;
    started.current = true;
    checkGarmin().then(() => setGarminError(null), (e) => setGarminError(e instanceof GarminSyncError ? e.message : "Garmin-Sync fehlgeschlagen."));
  }, [config]);
  const n = config?.pending.length ?? 0;
  if (!n) return null;
  return (
    <Card className="mt-5 p-4">
      <p className="font-semibold">{n === 1 ? "1 neue Einheit" : `${n} neue Einheiten`} von Garmin</p>
      <p className="mt-0.5 text-sm text-soft">Zone, Intervalle und Art erkennt die App. Vor dem Speichern siehst du alles noch einmal.</p>
      <Button variant="plate" className="mt-3 w-full" onClick={() => navigate("import?garmin=1")}>Ansehen und importieren</Button>
    </Card>
  );
}

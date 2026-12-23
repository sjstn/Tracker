import { useEffect, useState } from "react";
import { lastGarminError, loadGarmin, type GarminConfig } from "../lib/garminSync";

/** Garmin-Einstellungen aus localStorage, aktualisiert sich bei Änderungen. */
export function useGarmin(): { config: GarminConfig | null; error: string | null } {
  const read = () => ({ config: loadGarmin(), error: lastGarminError() });
  const [state, setState] = useState(read);
  useEffect(() => {
    const on = () => setState(read());
    window.addEventListener("garmin-sync", on);
    window.addEventListener("storage", on);
    return () => { window.removeEventListener("garmin-sync", on); window.removeEventListener("storage", on); };
  }, []);
  return state;
}

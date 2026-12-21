import { useLiveQuery } from "dexie-react-hooks";
import { getSettings } from "../db/db";
import { effectiveMaxHr } from "../lib/hrZones";
import { currentAge } from "../lib/profile";

/** Max-HF für Zonen-Anzeigen: eigener Wert, sonst Schätzung aus dem Alter. undefined = lädt, null = unbekannt. */
export function useMaxHr(): number | null | undefined {
  return useLiveQuery(async () => {
    const s = await getSettings();
    return effectiveMaxHr(s.maxHr, currentAge(s))?.value ?? null;
  }, []);
}

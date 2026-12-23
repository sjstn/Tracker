import { useLiveQuery } from "dexie-react-hooks";
import { getSettings } from "../db/db";
import { settingsZones, type ZoneBounds } from "../lib/hrZones";

/** Pulszonen für Anzeigen: von der Uhr, sonst aus Max-HF oder Alter. undefined = lädt, null = unbekannt. */
export function useZones(): ZoneBounds | null | undefined {
  return useLiveQuery(async () => settingsZones(await getSettings()), []);
}

import { addDays } from "./days";
import { isoDate } from "./format";

/* Garmin-Sync über den eigenen Cloudflare Worker (siehe worker/).
   Adresse und Schlüssel liegen nur in localStorage auf diesem Gerät, nicht in der Datenbank:
   So landen sie nie in einer Sicherungsdatei. */

const KEY = "garmin-sync";
const MAX_SEEN = 5000;
/** So viele ältere Aktivitäten lädt der Import auf einmal */
export const BATCH = 40;
export const CHECK_EVERY_MS = 60 * 60 * 1000;

export interface GarminConfig {
  url: string;
  token: string;
  /** Ab diesem Tag werden Aktivitäten geholt */
  since: string;
  /** Letzte erfolgreiche Abfrage (ms) */
  lastCheck: number | null;
  /** Garmin-Kennungen, die schon angesehen wurden (importiert oder weggelassen) */
  seen: number[];
  /** Neue Kennungen aus der letzten Abfrage */
  pending: number[];
  /** Ältere Aktivitäten aus „Alle holen“, neueste zuerst; werden blockweise importiert */
  backlog: number[];
}

export interface GarminListItem { id: number; start: string | null; startGmt?: string | null; type: string | null; seconds: number | null; meters: number | null }

export function loadGarmin(): GarminConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!c || typeof c.url !== "string" || typeof c.token !== "string") return null;
    return {
      url: c.url, token: c.token,
      since: typeof c.since === "string" ? c.since : addDays(isoDate(), -14),
      lastCheck: typeof c.lastCheck === "number" ? c.lastCheck : null,
      seen: Array.isArray(c.seen) ? c.seen.filter((x: unknown) => typeof x === "number") : [],
      pending: Array.isArray(c.pending) ? c.pending.filter((x: unknown) => typeof x === "number") : [],
      backlog: Array.isArray(c.backlog) ? c.backlog.filter((x: unknown) => typeof x === "number") : [],
    };
  } catch { return null; }
}

export function saveGarmin(c: GarminConfig | null) {
  if (!c) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify({ ...c, seen: c.seen.slice(-MAX_SEEN) }));
  window.dispatchEvent(new Event("garmin-sync"));
}

/** Adresse prüfen: nur https (außer lokal zum Testen), ohne Pfad am Ende. */
export function normalizeWorkerUrl(v: string): string | null {
  try {
    const u = new URL(v.trim());
    if (u.protocol !== "https:" && u.hostname !== "localhost") return null;
    return u.origin;
  } catch { return null; }
}

/** Nur Ausdauer, die die App kennt; unbekannte Art wird zur Sicherheit mitgenommen und beim Lesen geprüft. */
export const isEnduranceType = (type: string | null) => !type || /run|cycl|bik|ride|spin|swim|treadmill/i.test(type);

export class GarminSyncError extends Error {
  /** Fehlercode des Workers; leer = nicht erreichbar */
  constructor(message: string, readonly code = "") { super(message); }
}

/** Fehler, die nur diese eine Aktivität betreffen (kaputte oder gelöschte Datei), nicht den ganzen Sync. */
export const singleActivityError = (e: unknown) => e instanceof GarminSyncError && (e.code === "file" || e.code === "garmin");

const OUTDATED = "Der Worker kann noch nicht blättern. Veröffentliche ihn neu (im Ordner worker: npx wrangler deploy).";

const MESSAGES: Record<string, string> = {
  unauthorized: "Der Sync-Schlüssel passt nicht zum Worker.",
  origin: "Der Worker erlaubt diese App-Adresse nicht (ALLOWED_ORIGIN).",
  garmin_key: "Garmin lehnt den Schlüssel ab. Vermutlich ist dein Personal API Key abgelaufen.",
  garmin_rate_limit: "Garmin bremst gerade. Versuch es später noch einmal.",
  not_configured: "Im Worker fehlt der Garmin-Schlüssel (GARMIN_API_KEY).",
  start: OUTDATED,
};

async function call(c: Pick<GarminConfig, "url" | "token">, path: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(c.url + path, { headers: { Authorization: `Bearer ${c.token}` }, cache: "no-store", referrerPolicy: "no-referrer" });
  } catch {
    throw new GarminSyncError("Der Worker ist nicht erreichbar. Prüf die Adresse und deine Verbindung.");
  }
  if (!res.ok) {
    const code = await res.json().then((b: { error?: string }) => b.error ?? "", () => "");
    throw new GarminSyncError(MESSAGES[code] ?? "Garmin-Sync fehlgeschlagen.", code || "http");
  }
  return res;
}

export async function listActivities(c: Pick<GarminConfig, "url" | "token">, since: string): Promise<GarminListItem[]> {
  const body = await (await call(c, `/activities?since=${since}`)).json();
  return Array.isArray(body?.activities) ? body.activities.filter((a: GarminListItem) => typeof a?.id === "number") : [];
}

/** Eine Seite der Liste (100 Stück, neueste zuerst). */
export async function listPage(c: Pick<GarminConfig, "url" | "token">, since: string, start: number): Promise<{ items: GarminListItem[]; limit: number }> {
  const body = await (await call(c, `/activities?since=${since}&start=${start}`)).json();
  // Ein alter Worker kennt start nicht und liefert immer die erste Seite
  if (body?.start !== start || typeof body?.limit !== "number") throw new GarminSyncError(OUTDATED);
  const items = Array.isArray(body.activities) ? body.activities.filter((a: GarminListItem) => typeof a?.id === "number") : [];
  return { items, limit: body.limit };
}

/** Garmin-Startzeit in UTC ("2026-12-21 15:03:32") wie im fitKey der importierten Einheiten. */
export function gmtIso(v: string | null | undefined): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(v)) return null;
  const d = new Date(v.slice(0, 19).replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const MAX_PAGES = 200;

/**
 * Alle Aktivitäten auflisten und die noch fehlenden Ausdauer-Einheiten in die Warteschlange legen.
 * `imported`: Startzeiten (ISO, UTC) der schon importierten Einheiten, die werden gar nicht erst geladen.
 */
/** `refetch`: Startzeiten (UTC) schon importierter Einheiten, die trotzdem noch einmal geladen werden, z. B. für Bestzeiten. */
export async function queueAll(imported: Set<string>, onPage: (listed: number) => void = () => {}, refetch: Set<string> = new Set()): Promise<number> {
  const c = loadGarmin();
  if (!c) return 0;
  const all: GarminListItem[] = [];
  const ids = new Set<number>();
  for (let page = 0, start = 0; page < MAX_PAGES; page++) {
    const { items, limit } = await listPage(c, "2000-01-01", start);
    start += limit;
    const fresh = items.filter((a) => !ids.has(a.id));
    fresh.forEach((a) => { ids.add(a.id); all.push(a); });
    onPage(all.length);
    if (items.length < limit || !fresh.length) break;
  }
  const skip = new Set([...c.seen, ...c.pending]);
  const backlog = all
    .filter((a) => isEnduranceType(a.type) && (refetch.has(gmtIso(a.startGmt) ?? "") || (!skip.has(a.id) && !imported.has(gmtIso(a.startGmt) ?? ""))))
    .map((a) => a.id);
  saveGarmin({ ...(loadGarmin() ?? c), backlog });
  return backlog.length;
}

/** Was der Import als Nächstes lädt: erst die neuen, sonst ein Block aus der Warteschlange. */
export function nextBatch(c: GarminConfig): { ids: number[]; fromBacklog: boolean } {
  return c.pending.length ? { ids: c.pending, fromBacklog: false } : { ids: c.backlog.slice(0, BATCH), fromBacklog: true };
}

export async function downloadActivity(c: Pick<GarminConfig, "url" | "token">, id: number): Promise<Uint8Array> {
  return new Uint8Array(await (await call(c, `/activity/${id}`)).arrayBuffer());
}

/** Abfrage-Zeitraum: ab dem eingestellten Tag, aber höchstens 60 Tage zurück, damit die Liste klein bleibt. */
export const queryStart = (c: GarminConfig, today: string) => {
  const floor = addDays(today, -60);
  return c.since > floor ? c.since : floor;
};

/** Neue Aktivitäten abfragen und als offen merken. */
export async function checkGarmin(today = isoDate()): Promise<number> {
  const c = loadGarmin();
  if (!c) return 0;
  const list = await listActivities(c, queryStart(c, today));
  const seen = new Set(c.seen);
  const pending = list.filter((a) => isEnduranceType(a.type) && !seen.has(a.id) && (!a.start || a.start.slice(0, 10) >= c.since)).map((a) => a.id);
  saveGarmin({ ...c, pending, lastCheck: Date.now() });
  return pending.length;
}

/** Nach dem Import: diese Kennungen nicht mehr anbieten. */
export function markSeen(ids: number[]) {
  const c = loadGarmin();
  if (!c) return;
  const done = new Set(ids);
  saveGarmin({ ...c, seen: [...c.seen.filter((x) => !done.has(x)), ...ids], pending: c.pending.filter((x) => !done.has(x)), backlog: c.backlog.filter((x) => !done.has(x)) });
}

/** Aktivitäten, die gerade nicht laden, ans Ende der Warteschlange: Sie blockieren den Rest nicht und kommen zuletzt noch einmal. */
export function deferIds(ids: number[]) {
  const c = loadGarmin();
  if (!c || !ids.length) return;
  const later = new Set(ids);
  saveGarmin({ ...c, backlog: [...c.backlog.filter((x) => !later.has(x)), ...c.backlog.filter((x) => later.has(x))] });
}

/** Neuer Zufallsschlüssel für Worker und App (256 Bit, URL-sicher). */
export function newSyncToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const LAST_ERROR = "garmin-sync-error";
export const lastGarminError = () => localStorage.getItem(LAST_ERROR);
export function setGarminError(msg: string | null) {
  if (msg) localStorage.setItem(LAST_ERROR, msg);
  else localStorage.removeItem(LAST_ERROR);
  window.dispatchEvent(new Event("garmin-sync"));
}

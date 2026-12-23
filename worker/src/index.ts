/*
 * Garmin-Sync für Tracker (Cloudflare Worker).
 *
 * Reicht genau zwei Dinge aus der Garmin Connect Personal API an die App durch:
 *   GET /activities?since=YYYY-MM-DD&start=N   Liste der eigenen Aktivitäten, je 100 ab Position N, neueste zuerst
 *                                              (nur Kennung, Start, Art, Dauer, Distanz)
 *   GET /activity/<id>                 Originaldatei einer Aktivität (ZIP mit .fit)
 *
 * Sicherheit:
 * - Der Garmin-Schlüssel liegt nur als Secret bei Cloudflare (GARMIN_API_KEY), nie in der App oder im Repo.
 * - Jede Anfrage braucht den Sync-Schlüssel (SYNC_TOKEN) als Bearer-Token; Vergleich in konstanter Zeit.
 * - Browser-Aufrufe nur von ALLOWED_ORIGIN.
 * - Keine anderen Pfade, keine Weitergabe beliebiger Garmin-Adressen, keine Speicherung, keine Logs.
 * - Fehlermeldungen von Garmin werden nicht weitergegeben (sie könnten Daten enthalten).
 */

export interface Env {
  GARMIN_API_KEY: string;
  SYNC_TOKEN: string;
  ALLOWED_ORIGIN: string;
}

const GARMIN = "https://personal.connectapi.garmin.com";
const TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";
const MAX_LIST = 100;
const MAX_START = 20_000;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

// Garmin-Zugang nur im Arbeitsspeicher dieser Instanz, gilt 24 h; wird eine Stunde vorher erneuert
let cached: { token: string; expires: number; keyHash: string } | null = null;

const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

function cors(origin: string | null, env: Env): Record<string, string> {
  if (!origin || origin !== env.ALLOWED_ORIGIN) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...SECURITY_HEADERS, ...headers, "Content-Type": "application/json" } });
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** Vergleich in konstanter Zeit über die Hashwerte, damit die Länge nichts verrät. */
export async function tokenMatches(given: string, expected: string): Promise<boolean> {
  if (!expected || expected.length < 32) return false; // zu kurzer Schlüssel: Worker bleibt zu
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function jwtExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (typeof payload.exp === "number") return payload.exp * 1000;
  } catch { /* kein JWT: vorsichtig 1 h */ }
  return Date.now() + 3600_000;
}

class GarminError extends Error {
  constructor(public status: number) { super(`Garmin ${status}`); }
}

async function garminToken(env: Env, fetcher: typeof fetch): Promise<string> {
  const keyHash = Array.from(await sha256(env.GARMIN_API_KEY)).join(",");
  if (cached && cached.keyHash === keyHash && cached.expires - Date.now() > 3600_000) return cached.token;
  const res = await fetcher(GARMIN + TOKEN_PATH, { method: "POST", headers: { Accept: "*/*", Authorization: `ApiKey ${env.GARMIN_API_KEY}` } });
  if (!res.ok) throw new GarminError(res.status);
  const token = (await res.text()).trim();
  cached = { token, expires: jwtExpiry(token), keyHash };
  return token;
}

async function garminGet(path: string, accept: string, env: Env, fetcher: typeof fetch): Promise<Response> {
  let res = await fetcher(GARMIN + path, { headers: { Accept: accept, Authorization: `Bearer ${await garminToken(env, fetcher)}` } });
  if (res.status === 401) {
    // Zugang abgelaufen oder widerrufen: einmal neu holen
    cached = null;
    res = await fetcher(GARMIN + path, { headers: { Accept: accept, Authorization: `Bearer ${await garminToken(env, fetcher)}` } });
  }
  if (!res.ok) throw new GarminError(res.status);
  return res;
}

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const str = (v: unknown) => (typeof v === "string" ? v : null);
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Nur die Felder, die die App braucht. */
export function slimActivity(a: Record<string, unknown>) {
  const type = a.activityType && typeof a.activityType === "object" ? (a.activityType as Record<string, unknown>).typeKey : null;
  return {
    id: numOrNull(a.activityId),
    start: str(a.startTimeLocal) ?? str(a.startTimeGMT),
    startGmt: str(a.startTimeGMT),
    type: str(type),
    seconds: numOrNull(a.duration),
    meters: numOrNull(a.distance),
  };
}

export async function handle(req: Request, env: Env, fetcher: typeof fetch = fetch): Promise<Response> {
  const origin = req.headers.get("Origin");
  const c = cors(origin, env);
  // Fremde Webseiten dürfen gar nicht erst anfragen
  if (origin && !c["Access-Control-Allow-Origin"]) return json({ error: "origin" }, 403, {});
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...c } });
  if (req.method !== "GET") return json({ error: "method" }, 405, c);

  const auth = req.headers.get("Authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!(await tokenMatches(given, env.SYNC_TOKEN))) return json({ error: "unauthorized" }, 401, c);
  if (!env.GARMIN_API_KEY) return json({ error: "not_configured" }, 500, c);

  const url = new URL(req.url);
  try {
    if (url.pathname === "/activities") {
      const since = url.searchParams.get("since");
      if (!isDay(since)) return json({ error: "since" }, 400, c);
      const startParam = url.searchParams.get("start") ?? "0";
      if (!/^\d{1,5}$/.test(startParam) || Number(startParam) > MAX_START) return json({ error: "start" }, 400, c);
      const start = Number(startParam);
      const today = new Date().toISOString().slice(0, 10);
      const q = new URLSearchParams({ start: String(start), limit: String(MAX_LIST), startDate: since, endDate: today });
      const res = await garminGet(`/activitylist-service/activities/search/activities?${q}`, "application/json", env, fetcher);
      const list = await res.json();
      const items = Array.isArray(list) ? list.filter((a) => a && typeof a === "object").map((a) => slimActivity(a as Record<string, unknown>)).filter((a) => a.id !== null) : [];
      return json({ activities: items, start, limit: MAX_LIST }, 200, c);
    }
    const m = url.pathname.match(/^\/activity\/(\d{1,20})$/);
    if (m) {
      const res = await garminGet(`/download-service/files/activity/${m[1]}`, "application/zip, application/x-zip-compressed, application/octet-stream", env, fetcher);
      const body = await res.arrayBuffer();
      if (!body.byteLength || body.byteLength > MAX_FILE_BYTES) return json({ error: "file" }, 502, c);
      return new Response(body, { status: 200, headers: { ...SECURITY_HEADERS, ...c, "Content-Type": "application/zip" } });
    }
    return json({ error: "not_found" }, 404, c);
  } catch (e) {
    // Nur den Status melden, nie den Inhalt der Garmin-Antwort
    const status = e instanceof GarminError ? e.status : 0;
    return json({ error: status === 401 || status === 403 ? "garmin_key" : status === 429 ? "garmin_rate_limit" : "garmin" }, 502, c);
  }
}

/** Nur für Tests: zwischengespeicherten Garmin-Zugang vergessen. */
export const resetCache = () => { cached = null; };

export default { fetch: (req: Request, env: Env) => handle(req, env) };

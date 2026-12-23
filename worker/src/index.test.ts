import { beforeEach, describe, expect, it, vi } from "vitest";
import { handle, resetCache, slimActivity, tokenMatches, type Env } from "./index";

const TOKEN = "s".repeat(43);
const env: Env = { GARMIN_API_KEY: "garmin-key", SYNC_TOKEN: TOKEN, ALLOWED_ORIGIN: "https://app.example" };
const jwt = (expSec: number) => `x.${btoa(JSON.stringify({ exp: expSec }))}.y`;

function garmin(routes: Record<string, () => Response>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    for (const [k, f] of Object.entries(routes)) if (url.includes(k)) return f();
    return new Response("nope", { status: 404 });
  });
}
const ok = () => ({ "/token": () => new Response(jwt(Date.now() / 1000 + 86400)) });
const req = (path: string, o: { token?: string; origin?: string; method?: string } = {}) =>
  new Request("https://w.example" + path, {
    method: o.method ?? "GET",
    headers: { ...(o.token !== undefined ? { Authorization: `Bearer ${o.token}` } : {}), ...(o.origin ? { Origin: o.origin } : {}) },
  });

beforeEach(() => resetCache());

describe("Zugang", () => {
  it("ohne oder mit falschem Sync-Schlüssel kein Garmin-Aufruf", async () => {
    const f = garmin(ok());
    expect((await handle(req("/activities?since=2026-12-01"), env, f)).status).toBe(401);
    expect((await handle(req("/activities?since=2026-12-01", { token: TOKEN + "x" }), env, f)).status).toBe(401);
    expect(f).not.toHaveBeenCalled();
  });
  it("zu kurzer Sync-Schlüssel hält den Worker zu", async () => {
    expect(await tokenMatches("abc", "abc")).toBe(false);
    expect(await tokenMatches(TOKEN, TOKEN)).toBe(true);
  });
  it("fremde Webseiten werden abgewiesen, die App bekommt CORS", async () => {
    expect((await handle(req("/activities", { origin: "https://evil.example", token: TOKEN }), env, garmin(ok()))).status).toBe(403);
    const pre = await handle(req("/activities", { origin: env.ALLOWED_ORIGIN, method: "OPTIONS" }), env, garmin(ok()));
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe(env.ALLOWED_ORIGIN);
  });
  it("nur GET und nur die zwei Pfade", async () => {
    expect((await handle(req("/activities", { token: TOKEN, method: "POST" }), env, garmin(ok()))).status).toBe(405);
    expect((await handle(req("/activity-service/activity/1", { token: TOKEN }), env, garmin(ok()))).status).toBe(404);
    expect((await handle(req("/activity/12a", { token: TOKEN }), env, garmin(ok()))).status).toBe(404);
  });
});

describe("Aktivitäten", () => {
  it("Liste nur mit den nötigen Feldern, Garmin-Zugang wird wiederverwendet", async () => {
    const f = garmin({
      ...ok(),
      "/activitylist-service": () => Response.json([{ activityId: 42, activityName: "Morgenlauf", startTimeLocal: "2026-12-22 07:00:00", startTimeGMT: "2026-12-22 06:00:00", activityType: { typeKey: "running" }, duration: 2700.5, distance: 7500, ownerFullName: "geheim" }]),
    });
    const res = await handle(req("/activities?since=2026-12-01", { token: TOKEN, origin: env.ALLOWED_ORIGIN }), env, f);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ activities: [{ id: 42, start: "2026-12-22 07:00:00", startGmt: "2026-12-22 06:00:00", type: "running", seconds: 2700.5, meters: 7500 }], start: 0, limit: 100 });
    await handle(req("/activities?since=2026-12-01", { token: TOKEN }), env, f);
    expect(f.mock.calls.filter(([u]) => String(u).includes("/token"))).toHaveLength(1);
    expect(String(f.mock.calls[1][0])).toContain("startDate=2026-12-01");
  });
  it("ungültiges Datum oder ungültige Position wird abgelehnt", async () => {
    expect((await handle(req("/activities?since=gestern", { token: TOKEN }), env, garmin(ok()))).status).toBe(400);
    for (const s of ["-1", "abc", "1e3", "999999", "20001"]) expect((await handle(req(`/activities?since=2026-12-01&start=${s}`, { token: TOKEN }), env, garmin(ok()))).status).toBe(400);
  });
  it("blättert mit start", async () => {
    const f = garmin({ ...ok(), "/activitylist-service": () => Response.json([]) });
    const res = await handle(req("/activities?since=2000-01-01&start=200", { token: TOKEN }), env, f);
    expect(await res.json()).toEqual({ activities: [], start: 200, limit: 100 });
    expect(String(f.mock.calls.at(-1)![0])).toContain("start=200&limit=100");
  });
  it("Datei wird als ZIP durchgereicht", async () => {
    const f = garmin({ ...ok(), "/download-service/files/activity/42": () => new Response(new Uint8Array([80, 75, 3, 4])) });
    const res = await handle(req("/activity/42", { token: TOKEN }), env, f);
    expect(res.headers.get("Content-Type")).toBe("application/zip");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([80, 75, 3, 4]));
  });
  it("Garmin-Fehler: nur ein Code, nie der Inhalt", async () => {
    const f = garmin({ "/token": () => new Response("Ungültiger Schlüssel für max@example.com", { status: 401 }) });
    const res = await handle(req("/activities?since=2026-12-01", { token: TOKEN }), env, f);
    expect(res.status).toBe(502);
    expect(await res.text()).toBe('{"error":"garmin_key"}');
  });
  it("abgelaufener Garmin-Zugang wird einmal erneuert", async () => {
    let first = true;
    const f = garmin({ ...ok(), "/activitylist-service": () => { if (first) { first = false; return new Response("", { status: 401 }); } return Response.json([]); } });
    expect((await handle(req("/activities?since=2026-12-01", { token: TOKEN }), env, f)).status).toBe(200);
  });
  it("slimActivity verträgt fehlende Felder", () => {
    expect(slimActivity({ activityId: 1 })).toEqual({ id: 1, start: null, startGmt: null, type: null, seconds: null, meters: null });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

// Einfache Ersatz-Umgebung für localStorage und Events in Node
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal("window", { dispatchEvent: () => true });

const { checkGarmin, deferIds, gmtIso, isEnduranceType, listPage, loadGarmin, markSeen, newSyncToken, nextBatch, normalizeWorkerUrl, queryStart, queueAll, saveGarmin, singleActivityError, BATCH, GarminSyncError, listActivities } = await import("./garminSync");

const base = { url: "https://w.example", token: "t".repeat(43), since: "2026-12-01", lastCheck: null, seen: [], pending: [], backlog: [] };
beforeEach(() => store.clear());

describe("Einstellungen", () => {
  it("Adresse nur https, ohne Pfad", () => {
    expect(normalizeWorkerUrl("https://x.workers.dev/activities")).toBe("https://x.workers.dev");
    expect(normalizeWorkerUrl("http://x.workers.dev")).toBeNull();
    expect(normalizeWorkerUrl("quatsch")).toBeNull();
  });
  it("Schlüssel: 256 Bit, URL-sicher, jedes Mal anders", () => {
    const a = newSyncToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSyncToken()).not.toBe(a);
  });
  it("nur Ausdauer, unbekannte Art wird geprüft", () => {
    expect(["running", "treadmill_running", "indoor_cycling", "road_biking", "lap_swimming", "virtual_ride"].every(isEnduranceType)).toBe(true);
    expect(isEnduranceType("strength_training")).toBe(false);
    expect(isEnduranceType("walking")).toBe(false);
    expect(isEnduranceType(null)).toBe(true);
  });
  it("Abfrage höchstens 60 Tage zurück", () => {
    expect(queryStart({ ...base, since: "2026-01-01" }, "2026-12-23")).toBe("2026-10-24");
    expect(queryStart(base, "2026-12-23")).toBe("2026-12-01");
  });
});

describe("checkGarmin", () => {
  it("merkt neue Ausdauer-Aktivitäten, Gesehene und Kraft fallen weg", async () => {
    saveGarmin({ ...base, seen: [1] });
    const fetchMock = vi.fn(async () => Response.json({ activities: [
      { id: 1, start: "2026-12-20 08:00:00", type: "running" },
      { id: 2, start: "2026-12-21 08:00:00", type: "running" },
      { id: 3, start: "2026-12-21 18:00:00", type: "strength_training" },
      { id: 4, start: "2026-11-30 08:00:00", type: "running" },
    ] }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkGarmin("2026-12-23")).toBe(1);
    expect(loadGarmin()?.pending).toEqual([2]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://w.example/activities?since=2026-12-01");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${base.token}`);
    markSeen([2]);
    expect(loadGarmin()).toMatchObject({ pending: [], seen: [1, 2] });
  });
  it("Fehler des Workers als verständliche Meldung", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "garmin_key" }, { status: 502 })));
    await expect(listActivities(base, "2026-12-01")).rejects.toThrow(GarminSyncError);
    await expect(listActivities(base, "2026-12-01")).rejects.toThrow("Personal API Key abgelaufen");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    await expect(listActivities(base, "2026-12-01")).rejects.toThrow("nicht erreichbar");
  });
});

describe("Alle holen", () => {
  // Worker mit 250 Aktivitäten, neueste zuerst, je Seite 100
  const all = [...Array(250)].map((_, i) => ({
    id: 1000 - i, start: null, startGmt: `2026-${String(12 - Math.floor(i / 25)).padStart(2, "0")}-01 08:00:00`,
    type: i % 5 === 0 ? "strength_training" : i % 7 === 0 ? "walking" : "running", seconds: 1800, meters: 5000,
  }));
  const worker = () => vi.fn(async (url: string) => {
    const start = Number(new URL(url).searchParams.get("start"));
    return Response.json({ activities: all.slice(start, start + 100), start, limit: 100 });
  });

  it("blättert durch alle Seiten, nimmt nur fehlende Ausdauer, schon Importierte und Gesehene nicht", async () => {
    saveGarmin({ ...base, seen: [999], pending: [998] });
    const f = worker();
    vi.stubGlobal("fetch", f);
    const pages: number[] = [];
    const imported = new Set([gmtIso(all[3].startGmt)!]); // id 997
    const n = await queueAll(imported, (k) => pages.push(k));
    expect(f).toHaveBeenCalledTimes(3);
    expect(String(f.mock.calls[2][0])).toContain("since=2000-01-01&start=200");
    expect(pages).toEqual([100, 200, 250]);
    const c = loadGarmin()!;
    expect(c.backlog).not.toContain(999);
    expect(c.backlog).not.toContain(998);
    expect(c.backlog.some((id) => all.find((a) => a.id === id)!.startGmt === all[3].startGmt)).toBe(false);
    expect(c.backlog.every((id) => all.find((a) => a.id === id)!.type === "running")).toBe(true);
    expect(n).toBe(c.backlog.length);
    expect(c.backlog[0]).toBeGreaterThan(c.backlog[1]); // neueste zuerst
  });

  it("zum Nachladen: schon Importierte und Gesehene mit Startzeit in refetch kommen wieder in die Warteschlange", async () => {
    saveGarmin({ ...base, seen: [999] });
    vi.stubGlobal("fetch", worker());
    const imported = new Set([gmtIso(all[1].startGmt)!]);
    await queueAll(imported, () => {}, new Set([gmtIso(all[1].startGmt)!]));
    expect(loadGarmin()!.backlog).toContain(999);
  });

  it("alter Worker ohne Blättern: klare Meldung statt Endlosschleife", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ activities: all.slice(0, 100) })));
    await expect(listPage(base, "2000-01-01", 100)).rejects.toThrow("npx wrangler deploy");
  });

  it("erst neue, dann Blöcke aus der Warteschlange; Gesehenes fällt raus, Fehlerhaftes ans Ende", () => {
    const backlog = [...Array(100)].map((_, i) => 500 - i);
    expect(nextBatch({ ...base, pending: [1, 2], backlog })).toEqual({ ids: [1, 2], fromBacklog: false });
    expect(nextBatch({ ...base, backlog }).ids).toEqual(backlog.slice(0, BATCH));
    saveGarmin({ ...base, backlog });
    markSeen([500, 499]);
    deferIds([498]);
    const c = loadGarmin()!;
    expect(c.backlog.slice(0, 2)).toEqual([497, 496]);
    expect(c.backlog.at(-1)).toBe(498);
    expect(c.seen).toEqual([500, 499]);
  });

  it("Startzeit in UTC wie im fitKey", () => {
    expect(gmtIso("2026-12-21 15:03:32")).toBe("2026-12-21T15:03:32.000Z");
    expect(gmtIso("2026-12-21T15:03:32.0")).toBe("2026-12-21T15:03:32.000Z");
    expect(gmtIso(null)).toBeNull();
    expect(gmtIso("gestern")).toBeNull();
  });

  it("nur kaputte Einzeldateien gelten als Einzelfehler", () => {
    expect(singleActivityError(new GarminSyncError("x", "file"))).toBe(true);
    expect(singleActivityError(new GarminSyncError("x", "garmin_rate_limit"))).toBe(false);
    expect(singleActivityError(new GarminSyncError("x"))).toBe(false);
  });
});

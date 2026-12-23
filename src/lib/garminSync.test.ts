import { beforeEach, describe, expect, it, vi } from "vitest";

// Einfache Ersatz-Umgebung für localStorage und Events in Node
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal("window", { dispatchEvent: () => true });

const { checkGarmin, isEnduranceType, loadGarmin, markSeen, newSyncToken, normalizeWorkerUrl, queryStart, saveGarmin, GarminSyncError, listActivities } = await import("./garminSync");

const base = { url: "https://w.example", token: "t".repeat(43), since: "2026-12-01", lastCheck: null, seen: [], pending: [] };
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

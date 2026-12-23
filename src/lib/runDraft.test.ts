import { beforeEach, describe, expect, it } from "vitest";
import { clearRunDraft, loadRunDraft, runDraftKey, saveRunDraft, type RunDraft } from "./runDraft";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
};
const draft: RunDraft = { date: "2026-12-23", plannedDate: null, sport: "run", planId: 1, swimStyle: null, rows: [{ dist: "800", min: "3", sec: "20" }], pause: { min: "2", sec: "" }, hr: "", note: "" };
let store: ReturnType<typeof mem>;
beforeEach(() => { store = mem(); });

describe("Zwischenstand", () => {
  it("je Termin getrennt", () => {
    saveRunDraft("a", draft, "2026-12-23", store);
    expect(loadRunDraft("a", "2026-12-23", store)).toEqual(draft);
    expect(loadRunDraft("b", "2026-12-23", store)).toBeNull();
    clearRunDraft("a", store);
    expect(loadRunDraft("a", "2026-12-23", store)).toBeNull();
  });
  it("ohne Termin bis zum nächsten Tag (Mitternacht), mit Termin länger", () => {
    saveRunDraft(undefined, draft, "2026-12-23", store);
    saveRunDraft("a", draft, "2026-12-23", store);
    expect(loadRunDraft(undefined, "2026-12-23", store)).toEqual(draft);
    expect(loadRunDraft(undefined, "2026-12-24", store)).toEqual(draft);
    expect(loadRunDraft(undefined, "2026-12-25", store)).toBeNull();
    expect(loadRunDraft("a", "2026-12-25", store)).toEqual(draft);
  });
  it("je Ausdauer-Art getrennt, ohne Termin nur bis zum nächsten Tag", () => {
    const key = runDraftKey(undefined, 5);
    expect(key).not.toBe(runDraftKey(undefined, 6));
    expect(runDraftKey("a", 5)).toBe("a");
    expect(runDraftKey(undefined, undefined)).toBeUndefined();
    saveRunDraft(key, draft, "2026-12-23", store);
    expect(loadRunDraft(undefined, "2026-12-23", store)).toBeNull();
    expect(loadRunDraft(key, "2026-12-24", store)).toEqual(draft);
    expect(loadRunDraft(key, "2026-12-25", store)).toBeNull();
  });
  it("nach zwei Wochen aufgeräumt", () => {
    saveRunDraft("a", draft, "2026-12-01", store);
    expect(loadRunDraft("a", "2026-12-23", store)).toBeNull();
  });
  it("kaputter oder fehlender Speicher stört nicht", () => {
    store.setItem("run-drafts", "{kaputt");
    expect(loadRunDraft("a", "2026-12-23", store)).toBeNull();
    saveRunDraft("a", draft, "2026-12-23", store);
    expect(loadRunDraft("a", "2026-12-23", store)).toEqual(draft);
    expect(loadRunDraft("a", "2026-12-23", null)).toBeNull();
  });
});

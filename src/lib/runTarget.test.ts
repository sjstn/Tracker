import { RUN_PLAN_FIELD_DEFAULTS } from "../db/db";
import { describe, expect, it } from "vitest";
import { boundsFromMax } from "./hrZones";
import { blankRunPlanForm, checkRun, describeTarget, formFromRunPlan, runPlanFromForm, validateRunPlan, type RunPlanForm } from "./runTarget";

const z2 = { sport: "run" as const, hrZone: null, targetKind: "duration" as const, targetValue: 45 * 60, paceMin: 390, paceMax: 420 };
const longrun = { sport: "run" as const, hrZone: null, targetKind: "distance" as const, targetValue: 15, paceMin: 375, paceMax: 405 };

describe("checkRun", () => {
  it("prüft Dauer und Pace", () => {
    expect(checkRun(z2, 7, 47 * 60)).toEqual({ reached: true, pace: "in", paceSec: 403 });
    expect(checkRun(z2, 8, 45 * 60).pace).toBe("fast");
    expect(checkRun(z2, 5, 40 * 60)).toMatchObject({ reached: false, pace: "slow" });
  });

  it("zählt knapp verfehlte Ziele als geschafft", () => {
    expect(checkRun(z2, 6.8, 44 * 60 + 50).reached).toBe(true);
    expect(checkRun(z2, 6.8, 43 * 60 + 59).reached).toBe(false);
    expect(checkRun(longrun, 14.95, 5600).reached).toBe(true);
    expect(checkRun(longrun, 14.8, 5600).reached).toBe(false);
  });

  it("ohne Pace-Bereich gibt es kein Pace-Urteil", () => {
    expect(checkRun({ ...longrun, paceMin: null, paceMax: null }, 15, 5600).pace).toBeNull();
    expect(checkRun({ ...longrun, paceMin: null }, 15, 15 * 300).pace).toBe("in");
  });
});

describe("describeTarget", () => {
  it("beschreibt Ziel und Pace", () => {
    expect(describeTarget(z2)).toBe("45 min · 6:30–7:00 /km");
    expect(describeTarget({ ...longrun, paceMin: null, paceMax: null })).toBe("15 km");
    expect(describeTarget({ ...longrun, paceMax: null })).toBe("15 km · nicht schneller als 6:15 /km");
    expect(describeTarget({ ...longrun, paceMin: null })).toBe("15 km · nicht langsamer als 6:45 /km");
  });
});

describe("Ziele je Sportart und Zone", () => {
  const zone2 = { sport: "run", targetKind: "duration", targetValue: 2700, paceMin: null, paceMax: null, hrZone: 2 } as const;
  it("beschreibt Zone mit Schlägen, Schwimmen in Metern, freies Ziel", () => {
    expect(describeTarget(zone2, boundsFromMax(190))).toBe("45 min · Zone 2: 114–133");
    expect(describeTarget(zone2, null)).toBe("45 min · Zone 2");
    expect(describeTarget({ ...zone2, sport: "swim", targetKind: "distance", targetValue: 1.5, hrZone: null }, boundsFromMax(190))).toBe("1.500 m");
    expect(describeTarget({ ...zone2, targetKind: "none", hrZone: null }, boundsFromMax(190))).toBe("Einfach machen");
    expect(describeTarget({ ...zone2, targetKind: "none" }, boundsFromMax(190))).toBe("Zone 2: 114–133");
    expect(describeTarget({ ...z2, sport: "bike_indoor" })).toBe("45 min");
  });
  it("Toleranz je Sportart, freies Ziel gilt als erreicht, Pace nur beim Laufen", () => {
    const swim = { ...zone2, sport: "swim", targetKind: "distance", targetValue: 1.5 } as const;
    expect(checkRun(swim, 1.48, 1800).reached).toBe(true);
    expect(checkRun(swim, 1.45, 1800).reached).toBe(false);
    expect(checkRun({ ...zone2, targetKind: "none" }, 1, 60).reached).toBe(true);
    expect(checkRun({ ...z2, sport: "bike_outdoor" }, 20, 2700).pace).toBeNull();
  });
});

describe("Arten-Formular", () => {
  const ok: RunPlanForm = { name: "Zone 2", sport: "run", swimStyle: "", targetKind: "duration", target: "45", paceFrom: "6,30", paceTo: "7:00",
    hrZone: "", incrementType: "", increment: "", cap: "", intervalBy: "distance", intervals: [], pause: { min: "", sec: "" } };

  it("wandelt Minuten und Pace in Sekunden und zurück", () => {
    expect(validateRunPlan(ok)).toEqual({});
    const p = runPlanFromForm(ok);
    expect(p).toEqual({ name: "Zone 2", sport: "run", swimStyle: null, targetKind: "duration", targetValue: 2700, paceMin: 390, paceMax: 420,
      hrZone: null, incrementType: null, incrementValue: null, targetCap: null, intervals: null, pauseSeconds: null });
    expect(formFromRunPlan({ ...RUN_PLAN_FIELD_DEFAULTS, ...p, id: 1, order: 0 })).toEqual({ ...ok, paceFrom: "6:30" });
  });

  it("Schwimmen in Metern, Steigerung und Zone überleben die Rundreise", () => {
    const swim: RunPlanForm = { ...ok, name: "Kraul", sport: "swim", swimStyle: "freestyle", targetKind: "distance", target: "1500", paceFrom: "", paceTo: "",
      hrZone: "2", incrementType: "fixed", increment: "100", cap: "2500" };
    expect(validateRunPlan(swim)).toEqual({});
    const p = runPlanFromForm(swim);
    expect(p).toMatchObject({ sport: "swim", swimStyle: "freestyle", targetValue: 1.5, hrZone: 2, incrementType: "fixed", incrementValue: 0.1, targetCap: 2.5, paceMin: null });
    expect(formFromRunPlan({ ...RUN_PLAN_FIELD_DEFAULTS, ...p, id: 1, order: 0 })).toEqual(swim);
    const dur = runPlanFromForm({ ...ok, incrementType: "fixed", increment: "5", cap: "60" });
    expect(dur).toMatchObject({ incrementValue: 300, targetCap: 3600 });
    expect(runPlanFromForm({ ...ok, incrementType: "percent", increment: "10", cap: "60" })).toMatchObject({ incrementValue: 10, targetCap: 3600 });
  });

  it("Pace nur beim Laufen, freies Ziel ohne Steigerung", () => {
    expect(runPlanFromForm({ ...ok, sport: "bike_indoor" })).toMatchObject({ paceMin: null, paceMax: null });
    expect(runPlanFromForm({ ...ok, targetKind: "none", target: "", incrementType: "fixed", increment: "5", cap: "60" }))
      .toMatchObject({ targetValue: 0, incrementType: null, incrementValue: null, targetCap: null });
    expect(validateRunPlan({ ...ok, targetKind: "none", target: "" })).toEqual({});
  });

  it("erklärt Fehler am Feld", () => {
    expect(validateRunPlan({ ...ok, name: " " }).name).toBeTruthy();
    expect(validateRunPlan({ ...ok, target: "" }).target).toContain("Minuten");
    expect(validateRunPlan({ ...ok, targetKind: "distance", target: "0" }).target).toContain("km");
    expect(validateRunPlan({ ...ok, sport: "swim", targetKind: "distance", target: "0" }).target).toContain("Meter");
    expect(validateRunPlan({ ...ok, paceFrom: "6:99" }).paceFrom).toBeTruthy();
    expect(validateRunPlan({ ...ok, paceFrom: "7:10" }).paceTo).toBeTruthy();
    expect(validateRunPlan({ ...ok, paceFrom: "", paceTo: "" })).toEqual({});
    expect(validateRunPlan({ ...ok, incrementType: "fixed", increment: "5", cap: "40" }).cap).toBe("Die Obergrenze darf nicht unter dem Ziel liegen.");
    // Nach der letzten Steigerung liegt das Ziel genau auf der Obergrenze
    expect(validateRunPlan({ ...ok, target: "60", incrementType: "fixed", increment: "5", cap: "60" })).toEqual({});
    expect(validateRunPlan({ ...ok, incrementType: "fixed", increment: "", cap: "60" }).increment).toBeTruthy();
  });
});

describe("Ziel Intervalle", () => {
  const f: RunPlanForm = { ...blankRunPlanForm("Intervall"), targetKind: "intervals", target: "", intervalBy: "distance",
    intervals: [{ dist: "800", min: "", sec: "" }, { dist: "800", min: "", sec: "" }], pause: { min: "2", sec: "" } };
  it("speichern, beschreiben und wieder laden", () => {
    const p = runPlanFromForm(f);
    expect(p).toMatchObject({ targetKind: "intervals", targetValue: 0, intervals: [{ km: 0.8, seconds: null }, { km: 0.8, seconds: null }], pauseSeconds: 120, incrementType: null });
    expect(describeTarget(p)).toBe("2 × 800 m, 2:00 Pause");
    expect(formFromRunPlan({ ...RUN_PLAN_FIELD_DEFAULTS, ...p, id: 1, order: 0 })).toEqual(f);
  });
  it("jede Einheit braucht einen Wert", () => {
    expect(validateRunPlan(f)).toEqual({});
    expect(validateRunPlan({ ...f, intervals: [...f.intervals, { dist: "", min: "", sec: "" }] }).intervals).toBeTruthy();
    expect(validateRunPlan({ ...f, intervals: [] }).intervals).toBeTruthy();
  });
  it("andere Ziele speichern keine Einheiten", () => {
    expect(runPlanFromForm({ ...f, targetKind: "duration", target: "45" })).toMatchObject({ intervals: null, pauseSeconds: null });
  });
  it("Steigerung aus einem früheren Ziel wird ignoriert", () => {
    const g: RunPlanForm = { ...f, incrementType: "fixed", increment: "", cap: "" };
    expect(validateRunPlan(g)).toEqual({});
    expect(runPlanFromForm(g).incrementType).toBeNull();
  });
});

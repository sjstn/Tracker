import Dexie, { type EntityTable } from "dexie";
import type {
  BodyweightEntry, CoachTargets, Exercise, Goal, LoggedExercise, LoggedSet, PlanDay, Routine, RoutineExercise,
  Run, RunPlan, SetTemplate, Settings, WorkoutDraft, WorkoutSession,
} from "./types";
import { validBounds } from "../lib/hrZones";

/** Neue Ausdauer-Felder (v3) mit Standardwerten; alte Läufe sind Sportart "Laufen". */
export const RUN_FIELD_DEFAULTS = {
  sport: "run", avgHr: null, swimStyle: null, poolLength: null, laps: null, hrZone: null, hrZoneMin: null, hrZoneMax: null,
  intervals: null, pauseSeconds: null, zoneSeconds: null, fitKey: null,
} satisfies Partial<Run>;
export const RUN_PLAN_FIELD_DEFAULTS = {
  sport: "run", swimStyle: null, hrZone: null, incrementType: null, incrementValue: null, targetCap: null, lastIncreaseOn: null, previousTarget: null,
  intervals: null, pauseSeconds: null,
} satisfies Partial<RunPlan>;
/** Ergänzt fehlende Felder, vorhandene bleiben. */
export const normalizeRun = <T extends object>(r: T) => ({ ...RUN_FIELD_DEFAULTS, ...r }) as T & typeof RUN_FIELD_DEFAULTS;
export const normalizeRunPlan = <T extends object>(p: T) => ({ ...RUN_PLAN_FIELD_DEFAULTS, ...p }) as T & typeof RUN_PLAN_FIELD_DEFAULTS;

export const DEFAULT_SETTINGS: Settings = {
  key: "profile",
  heightCm: null,
  // Empfohlene Standard-Philosophie aus der Planung
  repTargetMin: 5,
  repTargetMax: 8,
  incrementType: "fixed",
  incrementValue: 2.5,
  warmupScheme: "percent_of_working",
  warmupValue: 50,
  weightRounding: 2.5,
  restSeconds: 120,
  accent: "amber",
  theme: "system",
  weekTemplate: [[], [], [], [], [], [], []],
  shiftMode: "continuous",
  name: null,
  birthDate: null,
  birthYear: null,
  maxHr: null,
  focus: "hybrid",
  setupSeen: false,
  weekCardHidden: false,
  tourSeen: false,
  lastBackupOn: null,
  backupSnoozedOn: null,
  coachEnabled: true,
  coachTargets: {},
  coachDismissed: [],
  coachRecapSeen: null,
  watchZones: null,
  zoneSource: "watch",
};

export const MUSCLE_GROUPS = ["Brust", "Rücken", "Beine", "Schultern", "Arme", "Bauch"] as const;

export const SCHEMA_V1 = {
  settings: "key",
  exercises: "++id, name, muscleGroup",
  routines: "++id, order",
  routineExercises: "++id, routineId, exerciseId",
  setTemplates: "++id, routineExerciseId",
  sessions: "++id, performedAt, routineId",
  loggedExercises: "++id, workoutSessionId, exerciseId",
  loggedSets: "++id, loggedExerciseId, workoutSessionId, exerciseId, [exerciseId+slotNumber], performedAt",
  bodyweight: "++id, recordedAt",
  runs: "++id, date",
  drafts: "key",
};

export const EXERCISE_LIBRARY: [string, (typeof MUSCLE_GROUPS)[number]][] = [
  ["Bankdrücken (Langhantel)", "Brust"], ["Schrägbankdrücken (Langhantel)", "Brust"],
  ["Bankdrücken (Kurzhantel)", "Brust"], ["Schrägbankdrücken (Kurzhantel)", "Brust"],
  ["Brustpresse (Maschine)", "Brust"], ["Cable Fly", "Brust"], ["Dips", "Brust"], ["Liegestütz", "Brust"],
  ["Kreuzheben", "Rücken"], ["Langhantelrudern", "Rücken"], ["Klimmzug", "Rücken"], ["Klimmzug (Untergriff)", "Rücken"],
  ["Latzug", "Rücken"], ["Rudern am Kabel (sitzend)", "Rücken"], ["Kurzhantelrudern", "Rücken"],
  ["T-Bar-Rudern", "Rücken"], ["Face Pull", "Rücken"],
  ["Kniebeuge", "Beine"], ["Frontkniebeuge", "Beine"], ["Beinpresse", "Beine"], ["Rumänisches Kreuzheben", "Beine"],
  ["Beinstrecker", "Beine"], ["Beinbeuger", "Beine"], ["Ausfallschritte (gehend)", "Beine"],
  ["Bulgarian Split Squat", "Beine"], ["Wadenheben (stehend)", "Beine"], ["Wadenheben (sitzend)", "Beine"], ["Hip Thrust", "Beine"],
  ["Schulterdrücken (Langhantel)", "Schultern"], ["Schulterdrücken (Kurzhantel, sitzend)", "Schultern"],
  ["Arnold Press", "Schultern"], ["Seitheben", "Schultern"], ["Reverse Fly", "Schultern"],
  ["Frontheben", "Schultern"], ["Aufrechtes Rudern", "Schultern"],
  ["Langhantelcurl", "Arme"], ["Kurzhantelcurl", "Arme"], ["Hammercurl", "Arme"], ["Scottcurl", "Arme"],
  ["Kabelcurl", "Arme"], ["Trizepsdrücken am Kabel", "Arme"], ["Trizepsstrecken über Kopf", "Arme"],
  ["French Press (Skull Crusher)", "Arme"], ["Enges Bankdrücken", "Arme"],
  ["Plank", "Bauch"], ["Hängendes Beinheben", "Bauch"], ["Kabel-Crunch", "Bauch"],
  ["Russian Twist", "Bauch"], ["Ab Wheel Rollout", "Bauch"],
];

export class AppDB extends Dexie {
  settings!: EntityTable<Settings, "key">;
  exercises!: EntityTable<Exercise, "id">;
  routines!: EntityTable<Routine, "id">;
  routineExercises!: EntityTable<RoutineExercise, "id">;
  setTemplates!: EntityTable<SetTemplate, "id">;
  sessions!: EntityTable<WorkoutSession, "id">;
  loggedExercises!: EntityTable<LoggedExercise, "id">;
  loggedSets!: EntityTable<LoggedSet, "id">;
  bodyweight!: EntityTable<BodyweightEntry, "id">;
  runs!: EntityTable<Run, "id">;
  drafts!: EntityTable<WorkoutDraft, "key">;
  runPlans!: EntityTable<RunPlan, "id">;
  planDays!: EntityTable<PlanDay, "date">;
  goals!: EntityTable<Goal, "id">;

  constructor(name = "tracker") {
    super(name);
    this.version(1).stores(SCHEMA_V1);
    this.version(2).stores({ runPlans: "++id, order", planDays: "date" });
    this.version(3).stores({}).upgrade(async (tx) => {
      await tx.table("runs").toCollection().modify((r) => { Object.assign(r, normalizeRun(r)); });
      await tx.table("runPlans").toCollection().modify((p) => { Object.assign(p, normalizeRunPlan(p)); });
    });
    // v4: Intervalle, nur fehlende Felder ergänzen
    this.version(4).stores({}).upgrade(async (tx) => {
      await tx.table("runs").toCollection().modify((r) => { Object.assign(r, normalizeRun(r)); });
      await tx.table("runPlans").toCollection().modify((p) => { Object.assign(p, normalizeRunPlan(p)); });
    });
    // v5: Ziele
    this.version(5).stores({ goals: "++id" });
    this.on("populate", async (tx) => {
      await tx.table("settings").add(DEFAULT_SETTINGS);
      await tx.table("exercises").bulkAdd(EXERCISE_LIBRARY.map(([name, muscleGroup]) => ({ name, muscleGroup, custom: false })));
    });
  }
}

export const db = new AppDB();

const isDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

const TARGET_FIELDS: (keyof CoachTargets)[] = ["enduranceMin", "easyShare", "strengthMin", "strengthMax", "bigSetsMin", "bigSetsMax", "smallSetsMin", "smallSetsMax", "restDaysMin"];

/** Nur gültige Zahlen übernehmen; Unbekanntes fällt weg. */
function cleanTargets(v: unknown): Partial<CoachTargets> {
  if (!v || typeof v !== "object") return {};
  const out: Partial<CoachTargets> = {};
  for (const k of TARGET_FIELDS) {
    const n = (v as Record<string, unknown>)[k];
    if (typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= (k === "enduranceMin" ? 3000 : 100)) out[k] = Math.round(n);
  }
  return out;
}

export async function getSettings(database: AppDB = db): Promise<Settings> {
  const s = { ...DEFAULT_SETTINGS, ...((await database.settings.get("profile")) ?? {}) };
  // Eigene Arrays, damit niemand versehentlich die Standardwerte verändert
  s.weekTemplate = Array.isArray(s.weekTemplate) && s.weekTemplate.length === 7 && s.weekTemplate.every(Array.isArray)
    ? s.weekTemplate.map((d) => [...d])
    : DEFAULT_SETTINGS.weekTemplate.map(() => []);
  if (s.shiftMode !== "fixedWeek") s.shiftMode = "continuous";
  if (s.focus !== "gym" && s.focus !== "cardio") s.focus = "hybrid";
  if (typeof s.birthYear !== "number") s.birthYear = null;
  s.name = typeof s.name === "string" && s.name.trim() ? s.name.trim() : null;
  if (!isDay(s.birthDate)) s.birthDate = null;
  s.setupSeen = s.setupSeen === true;
  s.weekCardHidden = s.weekCardHidden === true;
  s.tourSeen = s.tourSeen === true;
  if (!isDay(s.lastBackupOn)) s.lastBackupOn = null;
  if (!isDay(s.backupSnoozedOn)) s.backupSnoozedOn = null;
  s.coachEnabled = s.coachEnabled !== false;
  s.coachTargets = cleanTargets(s.coachTargets);
  s.coachDismissed = Array.isArray(s.coachDismissed)
    ? s.coachDismissed.filter((d) => d && typeof d.key === "string" && (isDay(d.week) || typeof d.planValue === "number"))
      .map((d) => (isDay(d.week) ? { key: d.key, week: d.week } : { key: d.key, planValue: d.planValue }))
    : [];
  if (!isDay(s.coachRecapSeen)) s.coachRecapSeen = null;
  const bounds = validBounds(s.watchZones?.bounds);
  s.watchZones = bounds && isDay(s.watchZones?.date) ? { bounds, date: s.watchZones!.date } : null;
  if (s.zoneSource !== "max") s.zoneSource = "watch";
  return s;
}

/** Einzelne Einstellungen ändern, immer auf dem frischen Stand: Sonst überschreibt ein schnelles zweites Feld das erste. */
export async function saveSettings(patch: Partial<Settings>, database: AppDB = db) {
  await database.transaction("rw", database.settings, async () => {
    await database.settings.put({ ...(await getSettings(database)), ...patch });
  });
}

/** Bittet den Browser, die Daten nicht automatisch zu löschen (wichtig auf iOS). */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

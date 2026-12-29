// Datenmodell nach "Gym Tracker – Milestone 1" (anml), umgesetzt für ein Gerät / eine Person.
// Die User-Tabelle entfällt; ihre Profil- und Standardwerte liegen in `Settings`.

export type IncrementType = "fixed" | "percent";
export type WarmupScheme = "percent_of_working" | "fixed_weight";
export type SetType = "warmup" | "working";
export type Accent = "amber" | "indigo" | "emerald" | "rose";
export type ThemeMode = "system" | "light" | "dark";

/** Verweis auf ein planbares Training: Kraftplan oder Laufart. */
export type TrainingRef = { kind: "routine"; id: number } | { kind: "runPlan"; id: number };
export type ShiftMode = "continuous" | "fixedWeek";
export type PlanItemStatus = "planned" | "done" | "skipped";
export interface PlanItem {
  id: string;
  ref: TrainingRef;
  status: PlanItemStatus;
  /** Name zum Zeitpunkt der Planung, falls der Plan später gelöscht wird */
  label: string;
}
export interface PlanDay {
  date: string; // YYYY-MM-DD, lokaler Tag
  /** Wochentag der Musterwoche (0 = Mo), aus dem der Tag stammt; null = eingefügte Pause */
  seq: number | null;
  items: PlanItem[];
}
/* ---------- Ausdauer (intern weiter "run"/"runPlan", damit Wochenplan und Sicherungen passen) ---------- */
/** Schwerpunkt aus dem Assistenten, steuert nur den Ersteinstieg. */
export type Focus = "gym" | "cardio" | "hybrid";

export type Sport = "run" | "bike_indoor" | "bike_outdoor" | "swim";
export type SwimStyle = "freestyle" | "breaststroke" | "backstroke" | "butterfly" | "mixed";
export type HrZone = 1 | 2 | 3 | 4 | 5;

/** Gelaufene Einheit eines Intervalltrainings */
export interface Interval { km: number; seconds: number }
/** Geplante Einheit: entweder Distanz oder Zeit */
export interface PlannedInterval { km: number | null; seconds: number | null }

/** Ausdauer-Art mit Ziel. Dauer in Sekunden, Distanz in km, Pace in Sekunden pro km. */
export interface RunPlan {
  id?: number;
  name: string;
  sport: Sport;
  /** null = Stil wird beim Eintragen gewählt */
  swimStyle: SwimStyle | null;
  targetKind: "duration" | "distance" | "none" | "intervals";
  targetValue: number;
  paceMin: number | null; // schnelleres Ende, nur Laufen
  paceMax: number | null; // langsameres Ende, nur Laufen
  hrZone: HrZone | null;
  /** Steigerung nach geschafftem Ziel; Wert in der Einheit des Ziels (s bzw. km) oder Prozent */
  incrementType: "fixed" | "percent" | null;
  incrementValue: number | null;
  /** Obergrenze für das Ziel, gleiche Einheit wie targetValue */
  targetCap: number | null;
  /** Tag der letzten Steigerung (YYYY-MM-DD), höchstens eine pro Kalenderwoche */
  lastIncreaseOn: string | null;
  /** Ziel vor der letzten Steigerung, für den Hinweis „letztes Mal 45 min geschafft“ */
  previousTarget?: number | null;
  /** Nur bei targetKind "intervals"; Pause zwischen den Einheiten in Sekunden */
  intervals?: PlannedInterval[] | null;
  pauseSeconds?: number | null;
  order: number;
}

/** Die sechs Progressionsfelder, überall gleich benannt. */
export interface ProgressionFields {
  repTargetMin: number;
  repTargetMax: number;
  incrementType: IncrementType;
  incrementValue: number;
  warmupScheme: WarmupScheme;
  warmupValue: number;
}
export type ProgressionOverrides = Partial<ProgressionFields>;

export interface Settings extends ProgressionFields {
  key: "profile";
  heightCm: number | null;
  /** Auf dieses Raster werden berechnete Gewichte gerundet (Prozent-Steigerung, Aufwärmsätze). */
  weightRounding: number;
  restSeconds: number;
  accent: Accent;
  theme: ThemeMode;
  /** Musterwoche: 7 Einträge ab Montag, [] = Ruhetag */
  weekTemplate: TrainingRef[][];
  shiftMode: ShiftMode;
  /** Aus dem Alter berechnet, damit es nicht veraltet */
  /** Vorname für die Begrüßung */
  name: string | null;
  /** Geburtsdatum YYYY-MM-DD; wenn gesetzt, geht es vor dem Geburtsjahr */
  birthDate: string | null;
  birthYear: number | null;
  /** Assistent wurde mit „Fertig" oder „Später" verlassen */
  setupSeen: boolean;
  /** Eigene maximale Herzfrequenz; null = aus dem Alter schätzen */
  maxHr: number | null;
  focus: Focus;
  /** Karte „Woche einrichten?" wurde weggeklickt */
  weekCardHidden: boolean;
  /** Einführung (Pläne, Übungen, Woche) wurde angesehen oder übersprungen */
  tourSeen: boolean;
  /** Tag der letzten gespeicherten Sicherung (YYYY-MM-DD) */
  lastBackupOn: string | null;
  /** Tag, an dem die Sicherungs-Erinnerung weggetippt wurde */
  backupSnoozedOn: string | null;
  /** Coach: Wochenbilanz und Hinweise */
  coachEnabled: boolean;
  /** Eigene Richtwerte; was fehlt, kommt aus dem Fokus */
  coachTargets: Partial<CoachTargets>;
  coachDismissed: CoachDismissal[];
  /** Montag der Woche, deren Rückblick am Montag weggetippt wurde */
  coachRecapSeen: string | null;
  /** Pulszonen der Uhr aus dem neuesten Garmin-Import: sechs Grenzen und Tag der Aktivität */
  watchZones: { bounds: number[]; date: string } | null;
  /** watch = Zonen der Uhr nutzen, sobald es welche gibt; max = immer aus der Max-HF */
  zoneSource: "watch" | "max";
}

/** Richtwerte des Coaches je Woche. Minuten, Prozent locker, Anzahl Einheiten, Arbeitssätze je Muskelgruppe. */
export interface CoachTargets {
  enduranceMin: number;
  easyShare: number;
  strengthMin: number;
  strengthMax: number;
  bigSetsMin: number;
  bigSetsMax: number;
  smallSetsMin: number;
  smallSetsMax: number;
  restDaysMin: number;
}

/** Weggetippter Hinweis: `week` = nur diese Woche (Montag), `planValue` = solange die Musterwoche diesen Wert hat. */
export interface CoachDismissal { key: string; week?: string; planValue?: number }

export interface Exercise {
  id?: number;
  name: string;
  muscleGroup: string;
  /** true = selbst angelegt, false = aus der Standard-Bibliothek */
  custom: boolean;
}

export interface Routine {
  id?: number;
  name: string;
  order: number;
}

/** Überschreibt Wiederholungsbereich und Steigerung; Aufwärmregeln liegen nur am Satz. */
export interface RoutineExercise extends Pick<ProgressionOverrides, "repTargetMin" | "repTargetMax" | "incrementType" | "incrementValue"> {
  id?: number;
  routineId: number;
  exerciseId: number;
  order: number;
}

export interface SetTemplate extends ProgressionOverrides {
  id?: number;
  routineExerciseId: number;
  slotNumber: number;
  type: SetType;
}

export interface WorkoutSession {
  id?: number;
  routineId: number | null;
  /** Name zum Zeitpunkt des Trainings, falls der Plan später gelöscht oder umbenannt wird */
  routineName: string | null;
  performedAt: string; // ISO-Zeitstempel
  notes: string | null;
  durationSeconds: number | null;
  /** Termin aus dem Wochenplan, der mit diesem Training erledigt wurde */
  planItemId?: string;
}

export interface LoggedExercise {
  id?: number;
  workoutSessionId: number;
  exerciseId: number;
  routineExerciseId: number | null;
  order: number;
}

export interface LoggedSet {
  id?: number;
  loggedExerciseId: number;
  // Denormalisiert für schnelle Abfrage der Historie je Übung und Satz-Slot
  workoutSessionId: number;
  exerciseId: number;
  performedAt: string;
  slotNumber: number;
  weight: number;
  reps: number;
  isWarmup: boolean;
  completed: boolean;
}

export interface BodyweightEntry {
  id?: number;
  weight: number;
  recordedAt: string;
}

/** Ausdauer-Einheit. Distanz immer in km, auch beim Schwimmen. */
export interface Run {
  id?: number;
  date: string; // YYYY-MM-DD
  km: number;
  seconds: number;
  note: string | null;
  planItemId?: string;
  runPlanId?: number;
  sport: Sport;
  avgHr: number | null;
  swimStyle: SwimStyle | null;
  /** Nur gesetzt, wenn über Bahnen eingetragen */
  poolLength: 25 | 50 | null;
  laps: number | null;
  /** Zone und Grenzen beim Speichern, damit alte Ergebnisse stabil bleiben */
  hrZone: HrZone | null;
  hrZoneMin: number | null;
  hrZoneMax: number | null;
  /** Einheiten eines Intervalltrainings; km und seconds sind dann deren Summe ohne Pausen */
  intervals?: Interval[] | null;
  pauseSeconds?: number | null;
  /** Sekunden in Zone 1–5 aus der Pulskurve (.fit); unter Zone 1 zählt zu Zone 1 */
  zoneSeconds?: number[] | null;
  /** Herkunft aus einer Garmin-Datei, verhindert doppelten Import */
  fitKey?: string | null;
  /** Schnellste Zeiten innerhalb der Einheit (nur Laufen aus .fit); [] = berechnet, keine; fehlt = noch nicht berechnet */
  bests?: { km: number; seconds: number }[] | null;
}

/* ---------- Laufendes Training (Entwurf, übersteht App-Neustarts) ---------- */
export interface DraftSet {
  slotNumber: number;
  isWarmup: boolean;
  weight: string;
  reps: string;
  /** Vorschlag der Progression, wird als Platzhalter angezeigt */
  targetWeight: number | null;
  targetReps: number | null;
  hint: string | null;
  completed: boolean;
}
export interface DraftExercise {
  key: string;
  exerciseId: number;
  routineExerciseId: number | null;
  sets: DraftSet[];
}
export interface WorkoutDraft {
  key: "current";
  startedAt: string;
  routineId: number | null;
  routineName: string | null;
  notes: string;
  exercises: DraftExercise[];
  restEndsAt: number | null;
  planItemId?: string | null;
  /** Nachtrag für einen vergangenen Tag (YYYY-MM-DD) */
  performedOn?: string | null;
}

/* ---------- Ziele ---------- */
/** lift: Gewicht × Wdh. bei einer Übung; time: Distanz unter einer Zeit; distance: Distanz am Stück; bodyweight: Körpergewicht */
export type GoalKind = "lift" | "time" | "distance" | "bodyweight";
export interface Goal {
  id?: number;
  kind: GoalKind;
  exerciseId: number | null;
  sport: Sport | null;
  /** time: Strecke, distance: Ziel-Distanz (km, auch beim Schwimmen) */
  km: number | null;
  /** time: Zielzeit in Sekunden */
  seconds: number | null;
  /** lift und bodyweight: kg */
  weight: number | null;
  /** lift: Wiederholungen, mindestens 1 */
  reps: number | null;
  /** Stand beim Anlegen, Startpunkt des Balkens (kg, Sekunden oder km); null = noch nichts da */
  startValue: number | null;
  createdOn: string;
  /** Optionales Zieldatum YYYY-MM-DD */
  deadline: string | null;
}

import type { EquipmentId, Exercise, MuscleId, PatternId, Zone } from '@/data/schema';

export type { Zone };

/** A calendar date as `YYYY-MM-DD`. Compares correctly as a string. */
export type IsoDate = string;

export type Sex = 'male' | 'female';
export type Level = 'beginner' | 'intermediate' | 'advanced';
export type Goal = 'hypertrophy' | 'strength' | 'endurance';

export type ZoneLevel = 0 | 1 | 2 | 3;
export type PushVariant = 'wall' | 'knees' | 'floor';
export type PlankVariant = 'knees' | 'floor';
export type EndFeedback = 'easy' | 'ok' | 'hard';

export type PullVariant = 'pullup' | 'row';

/** Result of the initial fitness test; a test not done is `null`. */
export type FitnessTestResult = {
  date: IsoDate;
  push: { variant: PushVariant; reps: number } | null;
  /** Pull-ups, or inverted rows when there are none; only asked with a pull-up bar. Absent: not asked. */
  pull?: { variant: PullVariant; reps: number } | null;
  chairStand: number | null;
  bridge: number | null;
  plank: { variant: PlankVariant; seconds: number } | null;
};

/** From `from` on (compared with the session id), the zone levels are `levels`. */
export type LevelEntry = { from: IsoDate; levels: Record<Zone, ZoneLevel> };

export type Profile = {
  sex: Sex;
  /** Null until the user says it. */
  age: number | null;
  heightCm: number;
  /** Levels at the start; later level-ups are in `levelHistory`, so done sessions stay frozen. */
  levels: Record<Zone, ZoneLevel>;
  levelHistory?: LevelEntry[];
  goal: Goal;
};

export type Schedule = {
  /** Training weekdays, 0 = Monday ... 6 = Sunday. */
  days: number[];
  /** Time budget per session, in minutes. */
  minutes: number;
  /** First day of the plan. */
  start: IsoDate;
  /** Length of the plan in weeks. */
  weeks: number;
  /** Make every fourth week a deload week. */
  deload: boolean;
};

/** A plate-loaded bar: its own weight, the smallest jump and the heaviest setup. */
export type BarConfig = { bar: number; step: number; max: number };

export type EquipmentConfig = {
  /** Available dumbbell weights, per dumbbell, in kg. */
  db: number[];
  /** Available kettlebell weights in kg. */
  kb: number[];
  bb: BarConfig;
  ez: BarConfig;
};

export type OwnedEquipment = Partial<Record<EquipmentId, boolean>>;

export type BodyWeightEntry = { date: IsoDate; kg: number };

/** How an exercise felt. Shifts the reps in reserve that were actually left. */
export type Rating = 'easy' | 'ok' | 'hard' | 'fail';

/**
 * What the user changed for one exercise in one session.
 * `reps` holds seconds for timed exercises.
 */
export type Override = { weight?: number; reps?: number; rating?: Rating };

/** Moves every session planned on or after `at` forward by `days`. */
export type Shift = { at: IsoDate; days: number };

export type AutoTemplateId =
  'FA' | 'FB' | 'FC' | 'UA' | 'UB' | 'LA' | 'LB' | 'PA' | 'PB' | 'QA' | 'QB' | 'GA' | 'GB';

/** The personal day of a weekday (0 = Monday ... 6 = Sunday). */
export type CustomTemplateId = `C${0 | 1 | 2 | 3 | 4 | 5 | 6}`;

export type TemplateId = AutoTemplateId | CustomTemplateId;

/** One exercise of a personal day. */
export type CustomItem = {
  exerciseId: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  /** Rest between sets in seconds. */
  rest: number;
};

/** A day of the user's own plan. At most one per weekday. */
export type CustomDay = { weekday: number; name: string; items: CustomItem[] };

/** Identifies a slot of a template: `<template>|<index>`. Swaps are stored per slot. */
export type SlotKey = `${TemplateId}|${number}`;

/** Identifies an exercise in a session: `<exerciseId>|<sessionId>`. */
export type OverrideKey = `${string}|${IsoDate}`;

/** A group of muscles the user can ask to favor in the generated plan. */
export type FocusGroup =
  'chest' | 'back' | 'shoulders' | 'arms' | 'abs' | 'glutes' | 'legs' | 'calves';

/**
 * An easier variant used instead of `exerciseId` from the session `from` on (chosen after 0 reps).
 * Sessions before `from` keep the original. `until` is the last session with the easier one: the
 * original comes back after it (the easier one reached the range maximum in all sets in a row).
 * `undone`: the user took the swap back (it was a mistake): the original returns from its old
 * estimate, without a fresh start at range.min and without a notice.
 */
export type EasierSwap = {
  exerciseId: string;
  easierId: string;
  from: IsoDate;
  until?: IsoDate;
  undone?: boolean;
};

/** Everything the engine needs to know about the user. */
export type EngineInput = {
  profile: Profile;
  schedule: Schedule;
  /** Multiplier applied to every automatically calculated weight (1 = 100 %). */
  loadScale: number;
  equipment: OwnedEquipment;
  equipmentConfig: EquipmentConfig;
  bodyWeights: BodyWeightEntry[];
  /** Exercise chosen by the user for a template slot. */
  swaps: Partial<Record<SlotKey, string>>;
  /** Easier variants in use from a session on; the plan before them stays as it was. */
  easierSwaps?: EasierSwap[];
  overrides: Partial<Record<OverrideKey, Override>>;
  /** Exercises that must never appear in a plan. */
  excluded: Partial<Record<string, true>>;
  /** Capacities reached in the previous block, by exercise id. */
  carried: Partial<Record<string, number>>;
  shifts: Shift[];
  /** `custom`: the training days and exercises come from `customPlan`. */
  planMode: 'auto' | 'custom';
  customPlan: CustomDay[];
  /** Muscle groups the generated plan favors, at most three. */
  focus: FocusGroup[];
  /** Result of the initial test; sets the starting capacity of the tested exercises. */
  fitnessTest?: FitnessTestResult | null;
  /** Answer to the safety questions; `flagged` blocks the plan. */
  safety?: { flagged: boolean } | null;
  /** Finished sessions and the ones skipped, by session id. */
  done?: Partial<Record<string, true>>;
  skipped?: Partial<Record<string, true>>;
  /** How a finished session felt, by session id. */
  endFeedback?: Partial<Record<string, EndFeedback>>;
  /** Today; a past session that was neither done nor skipped does not use up the feedback of the one before. */
  today?: IsoDate;
  /** Pair plan: a slot nothing fits falls back to another pattern of the same zone (see `pairInput`). */
  zoneFallback?: boolean;
};

export type Catalog = {
  /** All exercises in dataset order. */
  readonly list: readonly Exercise[];
  readonly byId: ReadonlyMap<string, Exercise>;
};

export type RepRange = { target: number; min: number; max: number };

/** An exercise assigned to a template slot. */
export type SlotPick = {
  key: SlotKey;
  /** The pattern that was filled; differs from the slot's own when a fallback was used. */
  pattern: PatternId;
  exerciseId: string;
};

export type TemplatePlan = {
  /**
   * In session order. `group`: the two exercises with the same group are done in alternation
   * (A1, A2, A1, A2...); it is the slot key of the first one, and they are next to each other.
   */
  items: (SlotPick & { sets: number; group?: SlotKey })[];
  /** Estimated duration in minutes of the training; warm-up and cool-down are on top of it. */
  minutes: number;
};

export type PlanItem = SlotPick & {
  sets: number;
  /** Alternating sets: shared by the two exercises done one set after the other (see `TemplatePlan`). */
  group?: SlotKey;
  /** Target, minimum and maximum repetitions for the goal. */
  reps: RepRange;
  /** Rest between sets in seconds. */
  rest: number;
};

export type Session = {
  /** Stable id: the date the session was originally planned for. */
  id: IsoDate;
  /** The date it is currently scheduled for (differs from `id` after a shift). */
  date: IsoDate;
  /** Days the session was moved forward. */
  shift: number;
  /** Week of the plan, starting at 0. */
  week: number;
  template: TemplateId;
  deload: boolean;
  /** Reps in reserve prescribed for this week. */
  rir: number;
  /** Estimated duration in minutes of the training; warm-up and cool-down are on top of it. */
  minutes: number;
  items: PlanItem[];
};

export type Plan = {
  sessions: Session[];
  /** Templates in the order they rotate through the training days. */
  split: readonly TemplateId[];
  templates: Partial<Record<TemplateId, TemplatePlan>>;
};

/** Why a prescription deviates from the ideal rep range. Translated by the UI. */
export type NoteKey =
  /** Even the lightest available weight is too heavy: use an easier variant. */
  | 'useEasierVariant'
  /** The first time a weighted exercise appears for a 14-17 year old: technique before load. */
  | 'techniqueFirst'
  /** The heaviest available weight is too light: reps are held at the range maximum. */
  | 'notEnoughWeight'
  /** A bodyweight exercise is easier than the range maximum: reps are held there, go to a harder variation. */
  | 'tooEasy';

export type WarmupSet = { weight: number; reps: number };

type PrescriptionBase = {
  /**
   * The estimated maximum this prescription is based on: one-rep max in kg
   * for weighted exercises, max reps or max seconds for the others.
   */
  capacity: number;
  /** True when the numbers come from the user (an edit or a non-neutral rating). */
  edited: boolean;
  rating?: Rating;
  note?: NoteKey;
};

export type WeightedPrescription = PrescriptionBase & {
  type: 'weighted';
  /** Load in kg; per hand for `pair` exercises. */
  weight: number;
  reps: number;
  /** Every weight the user could choose instead. */
  options: number[];
  /** Ramp-up sets before the first heavy compound exercise of a session. */
  warmup?: WarmupSet[];
};

export type RepsPrescription = PrescriptionBase & { type: 'reps'; reps: number };

export type TimedPrescription = PrescriptionBase & { type: 'timed'; seconds: number };

export type Prescription = WeightedPrescription | RepsPrescription | TimedPrescription;

/** What the last feedback changes for one exercise of the next session done (spec v2 §7.2). */
export type NextSessionChange = {
  kind: 'dropSet' | 'fewerReps' | 'plusOneRep' | 'none';
  reason: 'hard' | 'easy' | 'underTarget';
};

export type LoadedItem = PlanItem & { prescription: Prescription; change?: NextSessionChange };

/**
 * An exercise of the plan that was replaced or removed because even the
 * lightest available weight is too heavy for the rep range (`weight` is that
 * lightest weight in kg, per hand for pairs); `easier`: a bodyweight variant
 * swapped for the easier one of its chain because the estimate is below the
 * range; `restored`: the original exercise is back after an easier-variant swap;
 * `displaced`: left out because an exercise measured by the fitness test went down its
 * chain onto the same movement pattern (`replacedBy` is that exercise);
 * `noEquipment`: the exercise needs equipment the person no longer has (`replacedBy` is the
 * exercise of the same zone used instead); `noEquipmentDropped`: nothing doable was found, so it is left out.
 */
export type SessionNotice = {
  kind:
    | 'replaced'
    | 'dropped'
    | 'easier'
    | 'restored'
    | 'covered'
    | 'displaced'
    | 'noEquipment'
    | 'noEquipmentDropped';
  /** The exercise that was in the plan. */
  exerciseId: string;
  /** The exercise used instead (only when `kind` is "replaced"). */
  replacedBy?: string;
  weight?: number;
};

export type LoadedSession = Omit<Session, 'items'> & {
  items: LoadedItem[];
  /** Set only when something was replaced or removed. */
  notices?: SessionNotice[];
};

/** Where the current estimate of an exercise comes from. */
export type CapacitySource = 'auto' | 'carry' | 'edit';

/** The running estimate for an exercise: its value and the week it was set in. */
export type Capacity = { value: number; week: number; source: CapacitySource };

export type LoadedPlan = Omit<Plan, 'sessions'> & {
  sessions: LoadedSession[];
  /** The latest estimate per exercise id after walking the whole plan. */
  capacity: Record<string, Capacity>;
};

/** What was actually achieved for one exercise in one finished session. */
export type HistoryEntry = {
  sessionId: IsoDate;
  exerciseId: string;
  /** The date the session was done on. */
  date: IsoDate;
  /** Load in kg (per hand for pairs); null for bodyweight and timed exercises. */
  weight: number | null;
  /** Repetitions per set, or seconds for timed exercises. */
  reps: number;
  /** Number of sets completed. */
  sets: number;
  /** Capacity estimate after this session (e1RM, max reps or max seconds). */
  capacity: number;
  rating: Rating | null;
  /** True when no set was really logged: the entry holds the planned reps, not what was done. */
  assumed?: true;
};

/** Heat level of a muscle relative to its optimal weekly volume, 0 (none) to 4 (above). */
export type VolumeTier = 0 | 1 | 2 | 3 | 4;

export type MuscleLoad = {
  /** Average sets per week in the window, by muscle. */
  perWeek: Partial<Record<MuscleId, number>>;
  /** Total sets in the window, by muscle. */
  total: Partial<Record<MuscleId, number>>;
  /** Last date each muscle was trained as a primary mover, regardless of the window. */
  last: Partial<Record<MuscleId, IsoDate>>;
  /** Length of the window in weeks. */
  weeks: number;
};

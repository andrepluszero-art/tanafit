import type { MuscleId, PatternId } from '@/data/schema';

import type { AutoTemplateId, FocusGroup, Goal, Level, Rating, RepRange } from './types';

/**
 * Starting level of the v1 formula: `strength` scales the baseline of weighted
 * exercises, `endurance` the baseline of bodyweight and timed ones. Without a
 * test result everyone starts from `beginner` (spec v2 §6.4); loads grow only
 * from what was actually done (spec v2 §6.5).
 */
export const LEVELS: Record<Level, { strength: number; endurance: number }> = {
  beginner: { strength: 0.55, endurance: 0.5 },
  intermediate: { strength: 1.0, endurance: 1.0 },
  advanced: { strength: 1.35, endurance: 1.5 },
};

/**
 * Progression from real data (spec v2 §6.5). "2 per 2": NSCA, Essentials of
 * Strength Training and Conditioning. Increase of +2-10 % of the load: ACSM
 * Position Stand 2009. 3 sessions for 14-17: stima (spec v2 §6.7); no
 * source gives the number, Faigenbaum & Myer 2010 only warn against
 * aggressive progressions. Bodyweight steps (+1 rep, +5 s) are stima too.
 */
export const PROGRESSION = {
  beat: 2,
  sessions: 2,
  sessionsMinor: 3,
  maxIncrease: 0.1,
  repsStep: 1,
  secondsStep: 5,
} as const;

/** Weighted exercises of 14-17 year olds never go below this many reps: stima (spec v2 §6.7). */
export const MINOR_MIN_REPS = 8;

/** Minimum hold of a timed exercise, also the start of a new one: stima (spec v2 §6.4). */
export const TIMED_MIN_SECONDS = 15;

/** 14-17 years old: the extra cautions of spec v2 §6.7 apply (Faigenbaum & Myer 2010). */
export function isTeen(age: number | null): boolean {
  return age !== null && age >= 14 && age < 18;
}

/**
 * Training goal: rep ranges and rest for compound and isolation exercises,
 * and the weekly number of hard sets per large muscle considered optimal.
 */
export const GOALS: Record<
  Goal,
  {
    compound: RepRange;
    isolation: RepRange;
    restCompound: number;
    restIsolation: number;
    weeklySets: readonly [min: number, max: number];
  }
> = {
  hypertrophy: {
    compound: { target: 8, min: 6, max: 10 },
    isolation: { target: 12, min: 10, max: 15 },
    restCompound: 105,
    restIsolation: 70,
    weeklySets: [10, 20],
  },
  strength: {
    compound: { target: 5, min: 4, max: 6 },
    isolation: { target: 10, min: 8, max: 12 },
    restCompound: 150,
    restIsolation: 90,
    weeklySets: [8, 15],
  },
  endurance: {
    compound: { target: 12, min: 10, max: 15 },
    isolation: { target: 15, min: 12, max: 20 },
    restCompound: 60,
    restIsolation: 45,
    weeklySets: [10, 20],
  },
};

/** The muscles of each group the user can favor. An exercise counts when one is a primary mover. */
export const FOCUS_GROUPS: Record<FocusGroup, readonly MuscleId[]> = {
  chest: ['chest'],
  back: ['lats', 'middle_back', 'lower_back', 'traps'],
  shoulders: ['shoulders'],
  arms: ['biceps', 'triceps', 'forearms'],
  abs: ['abs'],
  glutes: ['glutes', 'abductors'],
  legs: ['quads', 'hamstrings', 'adductors'],
  calves: ['calves'],
};

/** Movement patterns that train each favorable group. */
export const FOCUS_PATTERNS: Record<FocusGroup, readonly PatternId[]> = {
  chest: ['push_horizontal', 'chest_fly'],
  back: ['pull_horizontal', 'pull_vertical'],
  shoulders: ['push_vertical', 'delts'],
  arms: ['biceps', 'triceps'],
  abs: ['core'],
  glutes: ['glute'],
  legs: ['squat', 'lunge', 'hinge'],
  calves: ['calves'],
};

/**
 * Minor slots that give way to a favored group, in order, with the group
 * they belong to (a favored group keeps its own slot).
 */
export const FOCUS_REPLACEABLE: readonly (readonly [PatternId, FocusGroup])[] = [
  ['calves', 'calves'],
  ['delts', 'shoulders'],
  ['rear_delts', 'shoulders'],
  ['traps', 'back'],
  ['forearms', 'arms'],
  ['biceps', 'arms'],
  ['triceps', 'arms'],
  ['chest_fly', 'chest'],
];

/** Most groups that can be favored at once. */
export const MAX_FOCUS = 3;

/** Patterns that train the lower body. They use different sex factors. */
export const LOWER_BODY_PATTERNS: ReadonlySet<PatternId> = new Set([
  'squat',
  'hinge',
  'lunge',
  'glute',
  'calves',
]);

/**
 * Session templates: ordered movement-pattern slots, most important first.
 * `variant` rotates which of the best candidates a slot picks, so that the
 * A, B and C days of a split do not repeat the same exercises.
 *
 * F full body · U upper · L lower · P push · Q pull · G legs
 */
export const TEMPLATES: Record<AutoTemplateId, { variant: number; slots: readonly PatternId[] }> = {
  FA: {
    variant: 0,
    slots: [
      'squat',
      'push_horizontal',
      'pull_horizontal',
      'hinge',
      'pull_vertical', // was push_vertical: pull sets at least equal push sets in a week
      'core',
      'biceps',
      'calves',
    ],
  },
  FB: {
    variant: 1,
    slots: [
      'hinge',
      'push_vertical',
      'pull_vertical',
      'lunge',
      'pull_horizontal', // was push_horizontal: pull sets at least equal push sets in a week
      'core',
      'triceps',
      'delts',
    ],
  },
  FC: {
    variant: 2,
    slots: [
      'lunge',
      'push_horizontal',
      'pull_horizontal',
      'glute',
      'delts',
      'core',
      'biceps',
      'triceps',
    ],
  },
  UA: {
    variant: 0,
    slots: [
      'push_horizontal',
      'pull_horizontal',
      'push_vertical',
      'pull_vertical',
      'delts',
      'biceps',
      'rear_delts', // was triceps: pull sets at least equal push sets in a week
      'core',
    ],
  },
  UB: {
    variant: 1,
    slots: [
      'push_vertical',
      'pull_vertical',
      'push_horizontal',
      'pull_horizontal',
      'rear_delts',
      'triceps',
      'biceps',
      'chest_fly',
    ],
  },
  LA: { variant: 0, slots: ['squat', 'hinge', 'lunge', 'glute', 'calves', 'core'] },
  LB: { variant: 1, slots: ['hinge', 'lunge', 'squat', 'glute', 'calves', 'core'] },
  PA: {
    variant: 0,
    slots: [
      'push_horizontal',
      'push_vertical',
      'push_horizontal',
      'delts',
      'triceps',
      'triceps',
      'core',
    ],
  },
  PB: {
    variant: 1,
    slots: ['push_vertical', 'push_horizontal', 'chest_fly', 'delts', 'triceps', 'triceps', 'core'],
  },
  QA: {
    variant: 0,
    slots: [
      'pull_vertical',
      'pull_horizontal',
      'pull_horizontal',
      'rear_delts',
      'biceps',
      'biceps',
      'core',
    ],
  },
  QB: {
    variant: 1,
    slots: [
      'pull_horizontal',
      'pull_vertical',
      'pull_horizontal',
      'rear_delts',
      'biceps',
      'biceps',
      'core',
    ],
  },
  GA: { variant: 0, slots: ['squat', 'hinge', 'lunge', 'glute', 'calves', 'core'] },
  GB: { variant: 1, slots: ['hinge', 'squat', 'lunge', 'glute', 'calves', 'core'] },
};

/** Which templates rotate through the week, by number of training days. */
export const SPLITS: Record<number, readonly AutoTemplateId[]> = {
  1: ['FA'],
  2: ['FA', 'FB'],
  3: ['FA', 'FB', 'FC'],
  4: ['UA', 'LA', 'UB', 'LB'],
  5: ['UA', 'LA', 'FC', 'UB', 'LB'],
  6: ['PA', 'QA', 'GA', 'PB', 'QB', 'GB'],
  7: ['PA', 'QA', 'GA', 'PB', 'QB', 'GB', 'FC'],
};

/** When nothing fits a slot, try this pattern instead. */
export const PATTERN_FALLBACKS: Partial<Record<PatternId, PatternId>> = {
  pull_vertical: 'pull_horizontal',
  chest_fly: 'push_horizontal',
  rear_delts: 'delts',
};

/** Reps in reserve per week of a four-week block; `deload` marks the easy week. */
export const BLOCK_WITH_DELOAD: readonly (number | 'deload')[] = [3, 2, 1, 'deload'];
export const BLOCK_WITHOUT_DELOAD: readonly (number | 'deload')[] = [3, 2, 1, 1];

/** Reps in reserve during a deload week. */
export const DELOAD_RIR = 4;

/**
 * Warm-up and cool-down, in seconds. They are NOT part of the minutes the user chose for the
 * training: those are all work. Every number here is a stima.
 */
export const WARM_COOL = {
  /** The shortest warm-up and cool-down: preparations, side pauses and the light set included. */
  minSeconds: 300,
  /** The longest ones, with the same things included. */
  maxSeconds: 480,
  /** One dynamic move (per side when unilateral): normal, shortest when time is short, longest when it is spare. */
  moveSeconds: 35,
  moveMinSeconds: 20,
  moveMaxSeconds: 40,
  /** One static stretch (per side when unilateral): normal, shortest, longest. */
  stretchSeconds: 30,
  stretchMinSeconds: 20,
  stretchMaxSeconds: 45,
  /** The light set of the first exercise, inside the warm-up. */
  lightSetSeconds: 45,
  /**
   * The preparation before every move (announcement of the next move, then "3, 2, 1"), once per
   * move even when it is done per side. stima: up to 7 s of announcement (at least 5 s) + 3 s of
   * "3, 2, 1"
   */
  prepSeconds: 10,
  /**
   * The pause between the two sides of a move: timer stopped, "Switch sides" and a short "3, 2, 1".
   * stima
   */
  sideSwitchSeconds: 5,
} as const;

/** Time model used to fit a session into its budget, in seconds. */
export const TIMING = {
  /** Extra warm-up sets before the first heavy compound exercise. */
  rampUp: 120,
  /** Changing equipment and setting up between exercises. */
  transition: 60,
  /**
   * Alternating sets: short rest between the first and the second exercise of a pair, including the
   * walk between the two stations (stima; Zhang, Weakley, Garcia-Ramos et al. 2025, PMC12011898).
   */
  supersetSwitch: 30,
  secondsPerRep: 3.5,
  /** Getting into position and unracking, per set. */
  setOverhead: 8,
  /** Fraction of the maximum hold a timed set lasts on average. */
  holdFraction: 0.8,
  /** Minutes per exercise used to cap the number of exercises. */
  minutesPerExercise: 7.5,
  minExercises: 3,
  maxExercises: 8,
} as const;

/**
 * Alternating sets save time. When false (the prudent choice) the exercises and the sets of each
 * are decided as if they were done in a row, and the saved time simply makes the session shorter:
 * the same work in less time. When true the saved time is spent on more sets, within the usual
 * caps; that was a jump of +45-57 % in weekly volume overnight, together with the higher perceived
 * exertion of alternating sets (Zhang, Weakley, Garcia-Ramos et al. 2025, PMC12011898), so it is off.
 */
export const SUPERSET_EXTRA_VOLUME = false;

/** Body weight assumed when the log is empty, in kg. */
export const DEFAULT_BODY_WEIGHT = 75;

/**
 * Strength relative to a man of the same body weight and level. The gap is
 * larger for the upper body than for the lower body.
 */
export const FEMALE_FACTORS = {
  weighted: { upper: 0.55, lower: 0.72 },
  bodyweight: { upper: 0.6, lower: 0.9 },
} as const;

/** After 40, expected strength drops by 0.8 % per year, down to 70 % at most. */
export const AGE = { from: 40, lossPerYear: 0.008, floor: 0.7 } as const;

/** Reps in reserve a rating adds to (or takes from) the prescribed amount. */
export const RATING_RIR: Record<Rating, number> = { easy: 2, ok: 0, hard: -1, fail: -2 };

/** Deload weeks use this share of the regular load. */
export const DELOAD_LOAD = 0.9;

/** Plate sizes in kg, heaviest first, used to load a bar. */
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5] as const;

/** A set counts in full for primary muscles and as this fraction for secondary ones. */
export const SECONDARY_SET_VALUE = 0.5;

/**
 * Small muscles need less direct volume: their optimal weekly range is the
 * goal's range multiplied by this factor.
 */
export const SMALL_MUSCLE_SCALE: Partial<Record<MuscleId, number>> = {
  neck: 0.4,
  forearms: 0.5,
  adductors: 0.5,
  abductors: 0.5,
  traps: 0.6,
  lower_back: 0.6,
  calves: 0.8,
};

/** Hours a muscle needs before the next hard session. */
export const RECOVERY_HOURS = 48;

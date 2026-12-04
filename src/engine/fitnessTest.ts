import { getExercise, zoneOf } from '@/data';
import type { Exercise } from '@/data/schema';

import type {
  EngineInput,
  FitnessTestResult,
  IsoDate,
  LevelEntry,
  PlankVariant,
  PullVariant,
  PushVariant,
  Sex,
  Zone,
  ZoneLevel,
} from './types';

// Every threshold below is a stima (spec v2 §6.3) unless noted: the sources only inspire them.
// Push-ups: inspired by the ACSM tables by sex. Chair stand: Rikli & Jones "normal" ranges at 60-64.
type Attempt = { variant: PushVariant; reps: number };

// stima (spec v2 §6.3): [L1, L2] thresholds of knee push-ups; a man never reaches L2 on the knees
const KNEES: Record<Sex, readonly [number, number]> = { male: [8, Infinity], female: [5, 15] };
const FLOOR_L2: Record<Sex, number> = { male: 15, female: 5 }; // stima (spec v2 §6.3)

function pushLevel(sex: Sex, { variant, reps }: Attempt): ZoneLevel {
  if (variant === 'wall') return 0;
  if (variant === 'knees') return byThresholds(reps, KNEES[sex]);
  return byThresholds(reps, [1, FLOOR_L2[sex]]);
}

/** Of two push-up attempts (e.g. wall then knees) keeps the one with the higher level. */
export function bestPushAttempt(a: Attempt, b: Attempt, sex: Sex): Attempt {
  return pushLevel(sex, b) > pushLevel(sex, a) ? b : a;
}

// stima (spec v2 §6.3) — soglie provvisorie da approvare: [L1, L2] of the pull test. Pull-ups
// count in full (chin to the bar); a woman needs fewer (as for push-ups, the sexes differ). Inverted
// rows (the easier exercise of the chain) never give L2, like the knee push-up for a man.
const PULLUPS: Record<Sex, readonly [number, number]> = { male: [1, 5], female: [1, 3] };
const ROWS: Record<Sex, readonly [number, number]> = { male: [5, Infinity], female: [3, Infinity] };

function pullLevel(sex: Sex, { variant, reps }: NonNullable<FitnessTestResult['pull']>): ZoneLevel {
  return byThresholds(reps, (variant === 'pullup' ? PULLUPS : ROWS)[sex]);
}

// stima (spec v2 §6.3): thresholds [L1, L2]
const CHAIR_STAND: Record<Sex, readonly [number, number]> = { male: [14, 20], female: [12, 18] };
const BRIDGE = [8, 15] as const; // stima (spec v2 §6.3), no source
const PLANK: Record<PlankVariant, readonly [number, number]> = {
  knees: [30, Infinity], // stima (spec v2 §6.3): never L2 on the knees
  floor: [10, 45],
};

function byThresholds(value: number, [l1, l2]: readonly [number, number]): ZoneLevel {
  return value >= l2 ? 2 : value >= l1 ? 1 : 0;
}

/**
 * Starting level of each zone from the initial test. The test gives at most
 * L2 (L3 comes only from progression) and at most L1 under 14. A test not
 * done counts as level 0. The pull level comes from the pull-up test when it
 * was done (only with a bar); skipped counts as 0; not asked (no bar, old
 * data) pull = push - 1, minimum 0.
 */
export function levelsFromTest(
  result: FitnessTestResult | null,
  sex: Sex,
  age: number | null,
): Record<Zone, ZoneLevel> {
  const cap: ZoneLevel = age !== null && age < 14 ? 1 : 2;
  const fit = (level: ZoneLevel): ZoneLevel => Math.min(level, cap) as ZoneLevel;
  const push = result?.push ? fit(pushLevel(sex, result.push)) : 0;
  return {
    push,
    pull: result?.pull
      ? fit(pullLevel(sex, result.pull))
      : // Skipped (null): level 0. Not asked (no bar, or old data): push - 1.
        result?.pull === null
        ? 0
        : (Math.max(0, push - 1) as ZoneLevel),
    legs: result?.chairStand != null ? fit(byThresholds(result.chairStand, CHAIR_STAND[sex])) : 0,
    posterior: result?.bridge != null ? fit(byThresholds(result.bridge, BRIDGE)) : 0,
    core: result?.plank ? fit(byThresholds(result.plank.seconds, PLANK[result.plank.variant])) : 0,
  };
}

/** The zone levels in force for a session id: the latest level-up on or before it. */
export function levelsAt(
  profile: {
    levels: Record<Zone, ZoneLevel>;
    levelHistory?: readonly LevelEntry[];
    age?: number | null;
  },
  date: IsoDate,
): Record<Zone, ZoneLevel> {
  const entries = (profile.levelHistory ?? []).filter((e) => e.from <= date);
  const levels = entries.reduce((a, b) => (b.from >= a.from ? b : a), {
    from: '',
    levels: profile.levels,
  }).levels;
  // Under 14 nothing goes above level 1, whatever was stored (e.g. the age was lowered later).
  if (profile.age == null || profile.age >= 14) return levels;
  return Object.fromEntries(
    Object.entries(levels).map(([zone, level]) => [zone, Math.min(level, 1)]),
  ) as Record<Zone, ZoneLevel>;
}

/** The canonical exercise of the test of a zone (push and plank have easier variants). */
export function testExerciseFor(zone: Zone): string | undefined {
  return {
    push: 'Pushups',
    legs: 'Chair_Sit_To_Stand',
    posterior: 'Butt_Lift_Bridge',
    core: 'Plank',
  }[zone as 'push' | 'legs' | 'posterior' | 'core'];
}

/** Whether a plan can be generated: needs the age, the safety answer, and no safety flag. */
export function canPlan(
  state: Pick<EngineInput, 'safety'> & { profile: Pick<EngineInput['profile'], 'age'> },
): 'ok' | 'needsAge' | 'needsSafety' | 'safetyBlocked' {
  if (state.profile.age === null) return 'needsAge';
  // An engine input that never asked (undefined) is fine; null is a question not answered yet.
  if (state.safety === null) return 'needsSafety';
  return state.safety?.flagged ? 'safetyBlocked' : 'ok';
}

const PUSH_ID: Record<PushVariant, string> = {
  wall: 'Wall_Push-Up',
  knees: 'Knee_Push-Up',
  floor: 'Pushups',
};
const PULL_ID: Record<PullVariant, string> = { pullup: 'Pullups', row: 'Inverted_Row' };
const MAX_STEPS = 8;
const HARDER_FACTOR = 0.6; // stima (spec v2 §6.3), per step harder in the chain
const EASIER_FACTOR = 1.5; // stima (spec v2 §6.3), per step easier in the chain

/** The exercise actually performed in the test of a zone, with the measured value. */
export function testedExercise(
  zone: Zone,
  test: FitnessTestResult | null | undefined,
): { id: string; value: number } | undefined {
  const m = test ? measured(zone, test) : undefined;
  return m && { id: m.id, value: m.value };
}

function measured(
  zone: Zone,
  test: FitnessTestResult,
): { id: string; value: number; harder: boolean } | undefined {
  // `harder`: whether the result may be extrapolated to harder variants. An easier variant
  // (wall/knee push-up, inverted row, knee plank) says nothing about the harder ones: the
  // person may not manage even one (prudent).
  if (zone === 'push' && test.push)
    return {
      id: PUSH_ID[test.push.variant],
      value: test.push.reps,
      harder: test.push.variant === 'floor',
    };
  if (zone === 'pull' && test.pull)
    return {
      id: PULL_ID[test.pull.variant],
      value: test.pull.reps,
      harder: test.pull.variant === 'pullup',
    };
  if (zone === 'legs' && test.chairStand != null)
    return { id: 'Chair_Sit_To_Stand', value: test.chairStand, harder: true };
  if (zone === 'posterior' && test.bridge != null)
    return { id: 'Butt_Lift_Bridge', value: test.bridge, harder: true };
  if (zone === 'core' && test.plank)
    return {
      id: test.plank.variant === 'knees' ? 'Knee_Plank' : 'Plank',
      value: test.plank.seconds,
      harder: test.plank.variant === 'floor',
    };
  return undefined;
}

/**
 * Capacity of a bodyweight exercise taken from the test: the measured value
 * for the tested exercise, converted along its progression chain for the
 * others. Undefined when the test says nothing about this exercise.
 */
export function capacityFromTest(
  exercise: Exercise,
  test: FitnessTestResult | null | undefined,
): number | undefined {
  const m = test && measured(zoneOf(exercise), test);
  if (!m) return undefined;
  for (const [dir, factor] of [
    ['harder', HARDER_FACTOR],
    ['easier', EASIER_FACTOR],
  ] as const) {
    if (dir === 'harder' && !m.harder) continue;
    let id: string | undefined = m.id;
    for (let step = 0; step <= MAX_STEPS && id; step++) {
      if (id === exercise.id) return m.value * factor ** step;
      id = getExercise(id)?.progression?.[dir];
    }
  }
  return undefined;
}

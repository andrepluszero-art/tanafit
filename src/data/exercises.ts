import rawExercises from '../../data/exercises.json';
import { type Exercise, ExerciseListSchema, type PatternId, type Zone } from './schema';

/**
 * The exercise catalog, in dataset order.
 *
 * The order is meaningful: when several exercises fit a template slot, the
 * plan builder prefers the ones that come first.
 */
export const EXERCISES: readonly Exercise[] = Object.freeze(ExerciseListSchema.parse(rawExercises));

const byId: ReadonlyMap<string, Exercise> = new Map(EXERCISES.map((e) => [e.id, e]));

export function getExercise(id: string): Exercise | undefined {
  return byId.get(id);
}

/** Like {@link getExercise}, for ids that are known to exist. */
export function requireExercise(id: string): Exercise {
  const exercise = byId.get(id);
  if (!exercise) throw new Error(`Unknown exercise id "${id}"`);
  return exercise;
}

/**
 * The identity of the progression chain of an exercise: the id of its easiest
 * member (following `progression.easier`). Exercises without links are their own chain.
 */
export function chainKey(
  exercise: Exercise,
  byId: { get(id: string): Exercise | undefined } = { get: getExercise },
): string {
  const seen = new Set<string>();
  let current = exercise;
  while (!seen.has(current.id)) {
    seen.add(current.id);
    const easier = byId.get(current.progression?.easier ?? '');
    if (!easier) break;
    current = easier;
  }
  return current.id;
}

/**
 * URL of an exercise photo: frame 0 is the start position, frame 1 the end.
 * `base` is the public base path of the app and ends with a slash.
 */
export function exercisePhotoUrl(
  id: string,
  frame: 0 | 1,
  base: string = import.meta.env.BASE_URL,
): string {
  return `${base}exercises/${id}/${frame}.webp`;
}

const ZONE_OF_PATTERN: Record<PatternId, Zone> = {
  push_horizontal: 'push',
  push_vertical: 'push',
  triceps: 'push',
  chest_fly: 'push',
  delts: 'push',
  pull_horizontal: 'pull',
  pull_vertical: 'pull',
  biceps: 'pull',
  rear_delts: 'pull',
  traps: 'pull',
  forearms: 'pull',
  squat: 'legs',
  lunge: 'legs',
  calves: 'legs',
  adductors: 'legs',
  abductors: 'legs',
  hinge: 'posterior',
  glute: 'posterior',
  core: 'core',
  neck: 'core',
};

/** The body zone of a movement pattern. */
export function zoneOfPattern(pattern: PatternId): Zone {
  return ZONE_OF_PATTERN[pattern];
}

/** The body zone of an exercise, from its first pattern. */
export function zoneOf(exercise: Exercise): Zone {
  return ZONE_OF_PATTERN[exercise.patterns[0]!];
}

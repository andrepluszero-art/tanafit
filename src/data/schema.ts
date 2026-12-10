/**
 * Schema of the exercise dataset (`data/exercises.json`).
 *
 * This file is the single source of truth for the dataset format: the Zod
 * schemas validate the data at build time and in CI, and the exported types
 * are inferred from them. It imports nothing but Zod so that plain Node
 * scripts can use it as well.
 */
import { z } from 'zod';

/** Muscle groups shown on the body map. */
export const MUSCLE_IDS = [
  'chest',
  'shoulders',
  'traps',
  'neck',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'lats',
  'middle_back',
  'lower_back',
  'glutes',
  'abductors',
  'adductors',
  'quads',
  'hamstrings',
  'calves',
] as const;

/**
 * Home equipment the user can own.
 *
 * db dumbbells · bench · bb barbell · rack · ez EZ bar · kb kettlebell ·
 * bar pull-up bar · dip dip bars · bands · box box/chair/step ·
 * ball exercise ball · medball medicine ball · towel a towel
 */
export const EQUIPMENT_IDS = [
  'db',
  'bench',
  'bb',
  'rack',
  'ez',
  'kb',
  'bar',
  'dip',
  'bands',
  'box',
  'ball',
  'medball',
  'towel',
] as const;

/**
 * Movement patterns. Session templates are ordered lists of these slots and
 * every slot is filled with an exercise that has the pattern. The last five
 * are not used by any template: their exercises only appear in the library.
 */
export const PATTERN_IDS = [
  'squat',
  'hinge',
  'lunge',
  'glute',
  'push_horizontal',
  'push_vertical',
  'pull_horizontal',
  'pull_vertical',
  'chest_fly',
  'delts',
  'rear_delts',
  'biceps',
  'triceps',
  'core',
  'calves',
  'traps',
  'forearms',
  'adductors',
  'abductors',
  'neck',
] as const;

/** How an exercise is dosed: by load, by repetitions or by time under tension. */
export const EXERCISE_TYPES = ['weighted', 'reps', 'timed'] as const;

/**
 * How the load of a weighted exercise is assembled:
 * `bar` a barbell, `ez` an EZ bar, `pair` one implement in each hand,
 * `single` one implement in total.
 */
export const LOAD_MODES = ['bar', 'ez', 'pair', 'single'] as const;

/** Implements that can stand in for each other in `pair` and `single` exercises. */
export const HAND_IMPLEMENTS = ['db', 'kb'] as const;

/** Body zones the training level is tracked for. */
export type Zone = 'push' | 'pull' | 'legs' | 'posterior' | 'core';

export const DIFFICULTY_LEVELS = ['beginner', 'intermediate', 'expert'] as const;

export const MuscleIdSchema = z.enum(MUSCLE_IDS);
export const EquipmentIdSchema = z.enum(EQUIPMENT_IDS);
export const PatternIdSchema = z.enum(PATTERN_IDS);
export const ExerciseTypeSchema = z.enum(EXERCISE_TYPES);
export const LoadModeSchema = z.enum(LOAD_MODES);
export const HandImplementSchema = z.enum(HAND_IMPLEMENTS);
export const DifficultyLevelSchema = z.enum(DIFFICULTY_LEVELS);

const text = z.string().trim().min(1);

/** A display name in every supported locale. */
export const LocalizedNameSchema = z.strictObject({
  en: text,
  it: text,
});

export const ExerciseSchema = z
  .strictObject({
    /**
     * Stable identifier. It is also the id of the record in the upstream
     * dataset and the name of the photo folder under `public/exercises/`.
     */
    id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Use letters, digits, "_" and "-" only'),

    name: LocalizedNameSchema,

    /** Template slots this exercise can fill. */
    patterns: z.array(PatternIdSchema).min(1),

    /**
     * Equipment alternatives. The exercise is available when every item of at
     * least one inner list is owned; an empty inner list means "no equipment".
     */
    equipment: z.array(z.array(EquipmentIdSchema)).min(1),

    type: ExerciseTypeSchema,

    /** Required for weighted exercises, absent otherwise. */
    loadMode: LoadModeSchema.optional(),

    /**
     * Expected performance of an intermediate male lifter:
     * - weighted: estimated one-rep max divided by body weight
     *   (per hand for `pair` exercises),
     * - reps: maximum repetitions in one set,
     * - timed: maximum hold in seconds.
     */
    baseline: z.number().positive(),

    /** Fixed rep range that overrides the range of the training goal. */
    repRange: z
      .strictObject({
        target: z.int().positive(),
        min: z.int().positive(),
        max: z.int().positive(),
      })
      .refine((r) => r.min <= r.target && r.target <= r.max, 'Expected min <= target <= max')
      .optional(),

    /** Performed one side at a time; sets and reps are per side. */
    unilateral: z.boolean(),

    /** Multi-joint movement (as opposed to isolation). */
    compound: z.boolean(),

    primary: z.array(MuscleIdSchema).min(1),
    secondary: z.array(MuscleIdSchema),

    level: DifficultyLevelSchema,

    /** Names to use when the exercise is done with a specific implement. */
    implementNames: z.partialRecord(HandImplementSchema, LocalizedNameSchema).optional(),

    /** The implement shown in the photos, when the exercise accepts several. */
    photoImplement: HandImplementSchema.optional(),

    /**
     * Offered as a replacement only. The plan builder never picks such an
     * exercise on its own while a regular one fits the slot.
     */
    swapOnly: z.literal(true).optional(),

    /** Needs another person: `required` always, `optional` only for a harder variant. */
    partner: z.enum(['required', 'optional']).optional(),

    /** Neighbouring variants of the same movement, easiest to hardest. Always reciprocal. */
    progression: z
      .strictObject({ easier: z.string().optional(), harder: z.string().optional() })
      .optional(),

    /** Step-by-step technique in every supported locale. */
    instructions: z.strictObject({
      en: z.array(text).min(1),
      it: z.array(text).min(1),
    }),
  })
  .superRefine((exercise, ctx) => {
    if (exercise.type === 'weighted' && !exercise.loadMode) {
      ctx.addIssue({
        code: 'custom',
        path: ['loadMode'],
        message: 'Weighted exercises need a loadMode',
      });
    }
    if (exercise.type !== 'weighted' && exercise.loadMode) {
      ctx.addIssue({
        code: 'custom',
        path: ['loadMode'],
        message: 'Only weighted exercises may have a loadMode',
      });
    }
    const overlap = exercise.secondary.filter((m) => exercise.primary.includes(m));
    if (overlap.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['secondary'],
        message: `Listed as both primary and secondary: ${overlap.join(', ')}`,
      });
    }
  });

export const ExerciseListSchema = z.array(ExerciseSchema).superRefine((list, ctx) => {
  const seen = new Set<string>();
  list.forEach((exercise, index) => {
    if (seen.has(exercise.id)) {
      ctx.addIssue({
        code: 'custom',
        path: [index, 'id'],
        message: `Duplicate exercise id "${exercise.id}"`,
      });
    }
    seen.add(exercise.id);
  });
});

export type MuscleId = z.infer<typeof MuscleIdSchema>;
export type EquipmentId = z.infer<typeof EquipmentIdSchema>;
export type PatternId = z.infer<typeof PatternIdSchema>;
export type ExerciseType = z.infer<typeof ExerciseTypeSchema>;
export type LoadMode = z.infer<typeof LoadModeSchema>;
export type HandImplement = z.infer<typeof HandImplementSchema>;
export type DifficultyLevel = z.infer<typeof DifficultyLevelSchema>;
export type LocalizedName = z.infer<typeof LocalizedNameSchema>;
export type Exercise = z.infer<typeof ExerciseSchema>;

/** Number of photo frames per exercise: start and end position. */
export const PHOTO_FRAMES = 2;

/**
 * A warm-up or cool-down exercise from free-exercise-db (spec v2 §7.5). `mobility`: a dynamic
 * move for the warm-up, `targets` are the movement patterns it prepares. `stretch`: a static
 * stretch for the cool-down, `targets` are the muscles it stretches. Never part of the main work.
 */
export const StretchSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),
    name: LocalizedNameSchema,
    kind: z.literal('mobility'),
    targets: z.array(PatternIdSchema),
    primary: z.array(MuscleIdSchema),
    /** Done one side at a time (left, then right): each side takes the whole time. */
    unilateral: z.boolean(),
    /** Halfway through the time, the direction is reversed (circles). */
    reverses: z.boolean(),
    /** What it needs besides the floor: any one of these will do (a wall, a chair or support). */
    needs: z.array(z.enum(['wall', 'chair'])).optional(),
    instructions: z.strictObject({ en: z.array(text).min(1), it: z.array(text).min(1) }),
  }),
  z.strictObject({
    id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),
    name: LocalizedNameSchema,
    kind: z.literal('stretch'),
    targets: z.array(MuscleIdSchema).min(1),
    primary: z.array(MuscleIdSchema),
    /** Done one side at a time (left, then right): each side takes the whole time. */
    unilateral: z.boolean(),
    /** Halfway through the time, the direction is reversed (circles). */
    reverses: z.boolean(),
    /** What it needs besides the floor: any one of these will do (a wall, a chair or support). */
    needs: z.array(z.enum(['wall', 'chair'])).optional(),
    instructions: z.strictObject({ en: z.array(text).min(1), it: z.array(text).min(1) }),
  }),
]);

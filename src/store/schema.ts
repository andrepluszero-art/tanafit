/**
 * Schemas of everything TanaFit persists. Stored data and imported backups
 * are validated against them before they reach the store.
 */
import { z } from 'zod';

import { EquipmentIdSchema } from '@/data/schema';
import { MAX_FOCUS } from '@/engine/constants';
import { isIsoDate } from '@/engine/dates';

/** Version of the state document. Bump it together with a migration. */
export const STATE_VERSION = 4;

const IsoDateSchema = z.string().refine(isIsoDate, 'Expected a date as YYYY-MM-DD');
const positive = z.number().positive().finite();

const ZoneLevelSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);

/** Look of the avatar (drawing only: the engine never reads it). */
export const BODY_SHAPES = ['hourglass', 'pear', 'invertedTriangle', 'rectangle', 'apple'] as const;
export const BODY_BUILDS = ['slim', 'athletic', 'sturdy'] as const;

export const ProfileSchema = z.object({
  sex: z.enum(['male', 'female']),
  /** Shape of the avatar; absent means the default of the sex. */
  shape: z.enum(BODY_SHAPES).optional(),
  /** Build of the avatar; absent means athletic. */
  build: z.enum(BODY_BUILDS).optional(),
  /** Null until the user says it; the plan is not generated without it (Task 1.3). */
  age: z.number().min(10).max(110).nullable(),
  heightCm: z.number().min(100).max(250),
  levels: z.object({
    push: ZoneLevelSchema,
    pull: ZoneLevelSchema,
    legs: ZoneLevelSchema,
    posterior: ZoneLevelSchema,
    core: ZoneLevelSchema,
  }),
  /** Level-ups after the start: the levels in force from a date on (done sessions stay frozen). */
  levelHistory: z
    .array(
      z.object({
        from: IsoDateSchema,
        levels: z.object({
          push: ZoneLevelSchema,
          pull: ZoneLevelSchema,
          legs: ZoneLevelSchema,
          posterior: ZoneLevelSchema,
          core: ZoneLevelSchema,
        }),
      }),
    )
    .optional(),
  goal: z.enum(['hypertrophy', 'strength', 'endurance']),
});

export const ScheduleSchema = z.object({
  days: z.array(z.int().min(0).max(6)).max(7),
  minutes: z.number().min(10).max(240),
  start: IsoDateSchema,
  weeks: z.int().min(1).max(52),
  deload: z.boolean(),
});

const BarConfigSchema = z.object({
  bar: z.number().min(0).finite(),
  step: z.number().min(0).finite(),
  max: z.number().min(0).finite(),
});

export const EquipmentConfigSchema = z.object({
  db: z.array(positive),
  kb: z.array(positive),
  bb: BarConfigSchema,
  ez: BarConfigSchema,
});

export const RatingSchema = z.enum(['easy', 'ok', 'hard', 'fail']);

export const OverrideSchema = z.object({
  weight: positive.optional(),
  reps: positive.optional(),
  rating: RatingSchema.optional(),
});

export const BodyWeightSchema = z.object({ date: IsoDateSchema, kg: positive });

/** Girth measurements in centimetres. Every field is optional. */
export const GIRTHS = ['neck', 'chest', 'waist', 'hips', 'arm', 'thigh'] as const;

export const MeasurementSchema = z.object({
  date: IsoDateSchema,
  neck: positive.optional(),
  chest: positive.optional(),
  waist: positive.optional(),
  hips: positive.optional(),
  arm: positive.optional(),
  thigh: positive.optional(),
});

/** Only Signal invitation links are accepted, so a backup or a typo cannot plant another URL. */
export function isAllowedChatLink(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && (hostname === 'signal.me' || hostname === 'signal.group');
  } catch {
    return false;
  }
}

const ActivitySchema = z.enum(['run', 'bike', 'treadmill']);
const KindSchema = z.enum(['strength', 'cardio']);

export const CustomItemSchema = z.object({
  exerciseId: z.string().min(1),
  sets: z.int().min(1).max(10),
  repsMin: z.int().min(1).max(100),
  repsMax: z.int().min(1).max(100),
  rest: z.int().min(0).max(600),
});

export const CustomDaySchema = z.object({
  weekday: z.int().min(0).max(6),
  name: z.string().trim().min(1).max(40),
  items: z.array(CustomItemSchema),
});

export const FocusGroupSchema = z.enum([
  'chest',
  'back',
  'shoulders',
  'arms',
  'abs',
  'glutes',
  'legs',
  'calves',
]);

const FlagsSchema = z.record(z.string(), z.literal(true));

const count = z.number().min(0).max(1000);

export const FitnessTestSchema = z.object({
  date: IsoDateSchema,
  push: z.object({ variant: z.enum(['wall', 'knees', 'floor']), reps: count }).nullable(),
  pull: z
    .object({ variant: z.enum(['pullup', 'row']), reps: count })
    .nullable()
    .optional(),
  chairStand: count.nullable(),
  bridge: count.nullable(),
  plank: z.object({ variant: z.enum(['knees', 'floor']), seconds: count }).nullable(),
});

/**
 * The second person who trains with the owner of the phone (couple mode). Only the owner's state
 * holds it; the partner's own data is stored under `personId`. `active: false`: removed but kept.
 */
export const PartnerSchema = z.object({
  personId: z.literal('p2'),
  name: z.string().min(1).max(30),
  since: IsoDateSchema,
  /** Weekdays (0 = Monday) trained together: a subset of the owner's training days. */
  pairDays: z.array(z.int().min(0).max(6)),
  active: z.boolean(),
});

export const AppStateSchema = z.object({
  version: z.literal(STATE_VERSION),
  /** The person this state belongs to; the other rows of the database carry the same id. */
  personId: z.string().min(1),
  name: z.string().max(30),
  fitnessTest: FitnessTestSchema.nullable(),
  /** Answer to the safety questions; `flagged` blocks the plan. */
  safety: z.object({ flagged: z.boolean(), date: IsoDateSchema }).nullable(),
  /** Date a parent confirmed for a minor. */
  minorAck: IsoDateSchema.nullable(),
  /** False while the app still shows the sample profile. */
  setupDone: z.boolean(),
  profile: ProfileSchema,
  schedule: ScheduleSchema,
  loadScale: z.number().min(0.1).max(3),
  equipment: z.partialRecord(EquipmentIdSchema, z.boolean()),
  equipmentConfig: EquipmentConfigSchema,
  bodyWeights: z.array(BodyWeightSchema),
  measurements: z.array(MeasurementSchema),
  /** Exercise chosen for a template slot, by slot key (`FA|0`). */
  swaps: z.record(z.string(), z.string()),
  /**
   * Easier variants chosen after 0 reps, in use from a session on (optional: older data has none).
   * `until` is the last session with the easier one; the original is back after it.
   */
  easierSwaps: z
    .array(
      z.object({
        exerciseId: z.string().min(1),
        easierId: z.string().min(1),
        from: IsoDateSchema,
        until: IsoDateSchema.optional(),
        undone: z.boolean().optional(),
      }),
    )
    .optional(),
  /** Edits and ratings, by `<exerciseId>|<sessionId>`. */
  overrides: z.record(z.string(), OverrideSchema),
  excluded: FlagsSchema,
  /** Capacities carried over from the previous block, by exercise id. */
  carried: z.record(z.string(), positive),
  shifts: z.array(z.object({ at: IsoDateSchema, days: z.int() })),
  /** Finished sessions, by session id. */
  done: FlagsSchema,
  /** Sessions the user decided to skip, by session id. */
  skipped: FlagsSchema,
  /** How a finished session felt, by session id (spec v2 §7.2). */
  endFeedback: z.record(z.string(), z.enum(['easy', 'ok', 'hard'])),
  /** Number of the current training block, starting at 1. */
  block: z.int().min(1),
  planMode: z.enum(['auto', 'custom']),
  /** At most one day per weekday. */
  customPlan: z.array(CustomDaySchema),
  /** Muscle groups the generated plan favors. */
  focus: z.array(FocusGroupSchema).max(MAX_FOCUS),
  social: z.object({
    displayName: z.string().max(30),
    shareMode: z.enum(['share', 'chat']),
    chatLink: z.string().refine(isAllowedChatLink).nullable(),
    recent: z.record(z.string(), z.array(z.int())),
    lastWeeklyFor: IsoDateSchema.nullable(),
  }),
  lastBackupAt: z.number().nullable(),
  /** Couple mode (optional: absent means no partner). */
  partner: PartnerSchema.nullable().optional(),
  /** Spoken guide in the workout (optional: absent means on where the browser can speak). */
  voice: z.boolean().optional(),
  /** The workout in progress, so reopening the app resumes it. */
  active: z
    .object({
      kind: KindSchema,
      sessionId: IsoDateSchema.optional(),
      activity: ActivitySchema.optional(),
      startedAt: z.number(),
    })
    .nullable(),
});

/** A finished strength or cardio workout. */
export const WorkoutLogSchema = z.object({
  /** `s:<sessionId>` for strength, `c:<startedAt ms>` for cardio. */
  id: z.string().min(1),
  kind: KindSchema,
  /** Local date the workout started. */
  date: IsoDateSchema,
  startedAt: z.number(),
  minutes: z.number().positive(),
  sessionId: IsoDateSchema.optional(),
  activity: ActivitySchema.optional(),
  km: z.number().positive().optional(),
  rpe: z.int().min(1).max(10).nullable(),
  kcal: z.int().nonnegative().nullable(),
  label: z.string().optional(),
  /** Minutes of cool-down already added to `minutes`; set once, so it is never added twice. */
  coolDown: z.int().positive().optional(),
});

export const HistoryEntrySchema = z.object({
  sessionId: IsoDateSchema,
  exerciseId: z.string().min(1),
  date: IsoDateSchema,
  weight: positive.nullable(),
  reps: positive,
  sets: z.int().positive(),
  capacity: positive,
  rating: RatingSchema.nullable(),
  assumed: z.literal(true).optional(),
});

/** Sets of one session: exercise id → reps (or seconds) done per set, null = not done. */
export const SetLogSchema = z.object({
  sessionId: IsoDateSchema,
  sets: z.record(z.string(), z.array(z.number().min(0).nullable())),
});

export const POSES = ['front', 'side', 'back'] as const;

export const PhotoSchema = z.object({
  id: z.string().min(1),
  date: IsoDateSchema,
  pose: z.enum(POSES),
  /** The compressed image as a data URL. */
  image: z.string().startsWith('data:image/'),
  createdAt: z.number(),
});

export type AppState = z.infer<typeof AppStateSchema>;
export type Partner = z.infer<typeof PartnerSchema>;
export type BodyShapeId = (typeof BODY_SHAPES)[number];
export type BodyBuildId = (typeof BODY_BUILDS)[number];
export type WorkoutLog = z.infer<typeof WorkoutLogSchema>;
export type Measurement = z.infer<typeof MeasurementSchema>;
export type Girth = (typeof GIRTHS)[number];
export type SetLog = z.infer<typeof SetLogSchema>;
export type Pose = (typeof POSES)[number];
export type Photo = z.infer<typeof PhotoSchema>;

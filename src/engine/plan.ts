import { chainKey, zoneOf, zoneOfPattern } from '@/data';
import {
  type Exercise,
  type MuscleId,
  PATTERN_IDS,
  type PatternId,
  type Zone,
} from '@/data/schema';

import {
  BLOCK_WITH_DELOAD,
  BLOCK_WITHOUT_DELOAD,
  DELOAD_RIR,
  FOCUS_GROUPS,
  FOCUS_PATTERNS,
  FOCUS_REPLACEABLE,
  GOALS,
  isTeen,
  MINOR_MIN_REPS,
  PATTERN_FALLBACKS,
  SPLITS,
  SUPERSET_EXTRA_VOLUME,
  TEMPLATES,
  TIMING,
} from './constants';
import { addDays, weekday } from './dates';
import { hasEquipment } from './equipment';
import { canPlan, levelsAt, testedExercise } from './fitnessTest';
import { warmCoolSeconds } from './stretching';
import { alternatingSeconds, type BlockSide, pairBlocks } from './supersets';
import type {
  AutoTemplateId,
  Catalog,
  CustomDay,
  EngineInput,
  Goal,
  IsoDate,
  OwnedEquipment,
  Plan,
  Prescription,
  RepRange,
  Session,
  SlotKey,
  SlotPick,
  TemplateId,
  TemplatePlan,
  ZoneLevel,
} from './types';

/** Reps in reserve of the first week of a block: what the measured reps leave for a working set. */
const FIRST_WEEK_RIR = BLOCK_WITH_DELOAD[0] as number;

export function slotKey(template: TemplateId, index: number): SlotKey {
  return `${template}|${index}`;
}

/**
 * 14-17 year olds never do a weighted exercise under 8 reps: the minimum and
 * the target are raised, the maximum is kept (Faigenbaum & Myer 2010; the
 * number 8 is a stima, spec v2 §6.7).
 */
function teenRange(range: RepRange, exercise: Exercise, teen: boolean): RepRange {
  if (!teen || exercise.type !== 'weighted' || range.min >= MINOR_MIN_REPS) return range;
  return {
    min: MINOR_MIN_REPS,
    target: Math.max(range.target, MINOR_MIN_REPS),
    max: Math.max(range.max, MINOR_MIN_REPS),
  };
}

/** Target, minimum and maximum reps of an exercise for a goal. */
export function repRange(exercise: Exercise, goal: Goal, teen = false): RepRange {
  const range =
    exercise.repRange ?? (exercise.compound ? GOALS[goal].compound : GOALS[goal].isolation);
  return teenRange(range, exercise, teen);
}

/** Rest between sets, in seconds. */
export function restSeconds(exercise: Exercise, goal: Goal): number {
  return exercise.compound ? GOALS[goal].restCompound : GOALS[goal].restIsolation;
}

/** What the alternating-sets time model needs of a planned item. */
export function itemSide(
  item: { sets: number; rest: number; reps: RepRange; prescription?: Prescription },
  exercise: Exercise,
): BlockSide {
  const p = item.prescription;
  // The prescribed reps or seconds when the item has them, else the target of the range.
  const seconds = p?.type === 'timed' ? p.seconds : undefined;
  const reps = p && p.type !== 'timed' ? p.reps : item.reps.target;
  return { sets: item.sets, setSeconds: setSeconds(exercise, reps, seconds), rest: item.rest };
}

/** Estimated duration of one working set, in seconds. `seconds`: the prescribed hold of a timed exercise. */
export function setSeconds(exercise: Exercise, reps: number, seconds?: number): number {
  const work =
    exercise.type === 'timed'
      ? (seconds ?? exercise.baseline * TIMING.holdFraction)
      : reps * TIMING.secondsPerRep;
  return (work + TIMING.setOverhead) * (exercise.unilateral ? 2 : 1);
}

/**
 * [C] Exercise chosen for a slot by the level of its zone, per pattern: index
 * 0 is level 0, index 1 level 1. From level 2 the v1 order decides. A pattern
 * missing here has no chain. Chain picks bypass `swapOnly`.
 */
export const LEVEL_CHAIN: Partial<Record<PatternId, readonly (string | undefined)[]>> = {
  push_horizontal: ['Wall_Push-Up', 'Knee_Push-Up'],
  squat: ['Chair_Sit_To_Stand', 'Bodyweight_Squat'],
  glute: ['Butt_Lift_Bridge', 'Butt_Lift_Bridge'],
  core: ['Knee_Plank', 'Plank'],
  pull_horizontal: ['Towel_Row', 'Towel_Row'],
  // Level 0: no assisted pull-up, the slot falls back to pull_horizontal.
  pull_vertical: [undefined, 'Band_Assisted_Pull-Up'],
};

export type Who = { level?: ZoneLevel; minor?: boolean };

/**
 * Exercises that can fill a pattern with the owned equipment, in order of
 * preference. Level 2-3: those whose primary muscle is favored, then weighted
 * ones, then dataset order. Level 0-1: only beginner exercises, bodyweight
 * before weighted. Partner-required exercises never appear (phase 1 is solo),
 * and under 14 nothing is weighted.
 */
export function candidates(
  pattern: PatternId,
  owned: OwnedEquipment,
  pool: readonly Exercise[],
  favored: ReadonlySet<MuscleId> = new Set(),
  { level = 2, minor = false }: Who = {},
): Exercise[] {
  const low = level <= 1;
  const rank = (e: Exercise) =>
    Number(!isFavored(e, favored)) * 2 +
    Number(low ? e.type === 'weighted' : e.type !== 'weighted');
  return pool
    .filter(
      (e) => e.patterns.includes(pattern) && hasEquipment(e, owned) && allowed(e, { level, minor }),
    )
    .sort((a, b) => rank(a) - rank(b));
}

/** The rules of the person for any exercise: no partner work (phase 1 is solo), nothing weighted under 14, only beginner exercises at level 0-1. */
function allowed(e: Exercise, { level = 2, minor = false }: Who): boolean {
  return (
    e.partner !== 'required' &&
    !(minor && e.type === 'weighted') &&
    !(level <= 1 && e.level !== 'beginner')
  );
}

export function isFavored(exercise: Exercise, favored: ReadonlySet<MuscleId>): boolean {
  return exercise.primary.some((m) => favored.has(m));
}

/** Picks one exercise per slot of a template. Slots nothing fits are dropped. */
export function fillTemplate(
  template: AutoTemplateId,
  input: Pick<
    EngineInput,
    'equipment' | 'swaps' | 'excluded' | 'focus' | 'profile' | 'fitnessTest' | 'zoneFallback'
  >,
  catalog: Catalog,
): SlotPick[] {
  const pool = catalog.list.filter((e) => !input.excluded[e.id]);
  const { slots, variant } = TEMPLATES[template];
  // Chains already in the template: two variants of one progression never share a session.
  // Movement patterns too: one exercise per pattern (an exercise counts for all of its patterns).
  const used = new Set<string>();
  const usedChains = new Set<string>();
  const usedPatterns = new Set<PatternId>();
  const isUsed = (e: Exercise) =>
    used.has(e.id) ||
    usedChains.has(chainKey(e, catalog.byId)) ||
    e.patterns.some((p) => usedPatterns.has(p));
  const picks: SlotPick[] = [];
  const favored = new Set(input.focus.flatMap((group) => FOCUS_GROUPS[group]));
  const minor = input.profile.age !== null && input.profile.age < 14;
  const find = (p: PatternId) => {
    const level = input.profile.levels[zoneOfPattern(p)];
    // [C] Level 0 skips vertical pulling: the slot falls back to pull_horizontal.
    return p === 'pull_vertical' && level === 0
      ? []
      : candidates(p, input.equipment, pool, favored, { level, minor });
  };
  const focusPatterns = input.focus.flatMap((group) => FOCUS_PATTERNS[group]);
  // One minor slot per session goes to a favored group, rotating with the day.
  const replaced = FOCUS_REPLACEABLE.map(([pattern, group]) =>
    input.focus.includes(group) ? -1 : slots.indexOf(pattern),
  ).find((i) => i >= 0);

  slots.forEach((slot, index) => {
    const key = slotKey(template, index);
    let pattern = slot;
    let options = find(pattern);
    if (index === replaced) {
      for (let k = 0; k < focusPatterns.length; k++) {
        const next = focusPatterns[(variant + k) % focusPatterns.length];
        const found = next && find(next);
        if (found?.some((e) => !isUsed(e)) && next) {
          pattern = next;
          options = found;
          break;
        }
      }
    }
    const fallback = PATTERN_FALLBACKS[pattern];
    if (options.length === 0 && fallback) {
      pattern = fallback;
      options = find(pattern);
    }
    if (options.length === 0 && input.zoneFallback) {
      // Pair plan: the partner has nothing for this slot at their level. Another pattern of the
      // same zone, doable with the shared equipment and the partner's rules, before leaving it out.
      const zone = zoneOfPattern(pattern);
      const alternatives = PATTERN_IDS.filter(
        (p) => zoneOfPattern(p) === zone && !usedPatterns.has(p),
      ).sort((a, b) => Number(slots.includes(a)) - Number(slots.includes(b)));
      for (const next of alternatives) {
        const found = find(next);
        if (found.some((e) => !isUsed(e))) {
          pattern = next;
          options = found;
          break;
        }
      }
    }
    if (options.length === 0) return;
    // The pattern is already covered by an exercise of this session (a template can repeat a pattern):
    // another pattern of the same zone instead, preferring one the template has no slot for.
    if (options.every(isUsed)) {
      const zone = zoneOfPattern(pattern);
      const alternatives = PATTERN_IDS.filter(
        (p) => zoneOfPattern(p) === zone && !usedPatterns.has(p),
      ).sort((a, b) => Number(slots.includes(a)) - Number(slots.includes(b)));
      for (const next of alternatives) {
        const found = find(next);
        if (found.some((e) => !isUsed(e))) {
          pattern = next;
          options = found;
          break;
        }
      }
    }
    const level = input.profile.levels[zoneOfPattern(pattern)];

    let pick: Exercise | undefined;

    // A swap chosen by the user wins as long as it is still doable.
    const swapId = input.swaps[key];
    const swap = swapId === undefined ? undefined : catalog.byId.get(swapId);
    // It must also pass the rules of the person (no weighted under 14, level, partner): the same as the swap lists.
    if (
      swap &&
      allowed(swap, { level: input.profile.levels[zoneOf(swap)], minor }) &&
      hasEquipment(swap, input.equipment) &&
      !isUsed(swap) &&
      !input.excluded[swap.id]
    ) {
      pick = swap;
    }

    const free = options.filter((e) => !isUsed(e));
    if (!pick) {
      // The exercise the test measured, when the reps the first week allows (the measured ones
      // minus the reps in reserve) reach the bottom of its range: that one, not an easier variant
      // chosen by the level. Below that, the general rule: the level's easier variant (Andrea,
      // 2026-12-04 and 2026-12-05).
      const tested = testedExercise(zoneOfPattern(pattern), input.fitnessTest);
      const exercise = tested && free.find((e) => e.id === tested.id);
      if (
        exercise?.type === 'reps' &&
        tested &&
        tested.value - FIRST_WEEK_RIR >= repRange(exercise, input.profile.goal).min
      )
        pick = exercise;
    }
    if (!pick) {
      const chainId = level <= 1 ? LEVEL_CHAIN[pattern]?.[level] : undefined;
      pick = free.find((e) => e.id === chainId);
    }

    if (!pick) {
      // Swap-only exercises are picked only when nothing else is left.
      const regular = free.filter((e) => !e.swapOnly);
      const preferred = regular.length > 0 ? regular : free;
      const best = preferred[0];
      if (!best) return;
      // Rotate among the top three of the best kind so A/B/C days differ.
      const rotation = preferred
        .filter((e) => e.type === best.type && isFavored(e, favored) === isFavored(best, favored))
        .slice(0, 3);
      pick = rotation[variant % rotation.length];
    }

    if (!pick) return;
    used.add(pick.id);
    usedChains.add(chainKey(pick, catalog.byId));
    for (const p of pick.patterns) usedPatterns.add(p);
    picks.push({ key, pattern, exerciseId: pick.id });
  });

  return picks;
}

/**
 * The blocks of the exercises that have sets, as indexes of `exercises`: two in alternation or one
 * in a row. With `groups` (the planned pairs) those are kept; without, they are worked out.
 */
function blocksOf(
  exercises: readonly Exercise[],
  sets: readonly number[],
  goal: Goal,
  groups?: readonly (string | undefined)[],
): number[][] {
  const active = exercises.map((_, i) => i).filter((i) => (sets[i] ?? 0) > 0);
  if (!groups) {
    return pairBlocks(
      active.map((i) => exercises[i]!),
      goal,
    ).map((block) => block.map((k) => active[k]!));
  }
  const blocks: number[][] = [];
  for (const i of active) {
    const group = groups[i];
    const mate = group === undefined ? undefined : blocks.find((b) => groups[b[0]!] === group);
    if (mate?.length === 1) mate.push(i);
    else blocks.push([i]);
  }
  return blocks;
}

/** Estimated duration of a session in seconds: warm-up and cool-down, sets, rests, transitions. */
export function sessionSeconds(
  exercises: readonly Exercise[],
  sets: readonly number[],
  goal: Goal,
  teen: boolean,
  budgetMinutes: number,
  groups?: readonly (string | undefined)[],
  /** Count every exercise in a row, as if nothing were alternated. */
  straight = false,
): number {
  const firstHeavy = exercises.findIndex((e) => e.type === 'weighted' && e.compound);
  const { warmUp, coolDown } = warmCoolSeconds(budgetMinutes);
  let seconds = warmUp + coolDown;
  const side = (i: number) => {
    const exercise = exercises[i]!;
    return {
      sets: sets[i] ?? 0,
      setSeconds: setSeconds(exercise, repRange(exercise, goal, teen).target),
      rest: restSeconds(exercise, goal),
    };
  };
  const blocks = straight
    ? exercises.flatMap((_, i) => ((sets[i] ?? 0) > 0 ? [[i]] : []))
    : blocksOf(exercises, sets, goal, groups);
  for (const block of blocks) {
    const [first, second] = block as [number, number | undefined];
    const a = side(first);
    if (second === undefined) {
      seconds += a.sets * a.setSeconds + (a.sets - 1) * a.rest + TIMING.transition;
    } else {
      // Alternating sets: the rests overlap; each exercise still needs its own set-up.
      seconds += alternatingSeconds(a, side(second)) + 2 * TIMING.transition;
    }
    if (block.includes(firstHeavy)) seconds += TIMING.rampUp;
  }
  return seconds;
}

/**
 * The most sets an exercise gets in a session: 2 at level 0-1 (ACSM, spec v2 §6.4), 3 above, 4 for
 * compounds and favored muscles unless the goal is endurance.
 */
export function maxSets(level: ZoneLevel, exercise: Exercise, focus: boolean, goal: Goal): number {
  if (level <= 1) return 2;
  return (exercise.compound || focus) && goal !== 'endurance' ? 4 : 3;
}

/**
 * Fits a template into the time budget: decides how many of the picked
 * exercises are kept and how many sets each gets. Exercises whose primary
 * muscle is in a favored group are kept first and get extra sets first.
 */
export function fitToTime(
  picks: readonly SlotPick[],
  input: Pick<EngineInput, 'profile' | 'schedule' | 'focus'>,
  catalog: Catalog,
): TemplatePlan {
  const goal = input.profile.goal;
  const budget = input.schedule.minutes * 60;
  const exercises = picks.map((pick) => {
    const exercise = catalog.byId.get(pick.exerciseId);
    if (!exercise) throw new Error(`Unknown exercise id "${pick.exerciseId}"`);
    return exercise;
  });
  const favored = new Set(input.focus.flatMap((group) => FOCUS_GROUPS[group]));
  const isFocus = exercises.map((e) => e.primary.some((m) => favored.has(m)));
  const sets = picks.map(() => 0);
  const levels = exercises.map((e) => input.profile.levels[zoneOf(e)]);
  // Level 0 starts with one set and may get a second; level 1 gets two; above that v1 rules.
  const start = levels.map((l) => (l === 0 ? 1 : 2));
  // Which exercises and how many sets are decided by the cost of the sets in a row, unless the
  // time saved by alternating sets is meant to become extra volume (SUPERSET_EXTRA_VOLUME).
  const cost = (straight = !SUPERSET_EXTRA_VOLUME): number =>
    sessionSeconds(
      exercises,
      sets,
      goal,
      isTeen(input.profile.age),
      input.schedule.minutes,
      undefined,
      straight,
    );

  // 1. Keep as many exercises as fit with two sets each, most important first.
  const lowZone = Math.min(...levels) <= 1;
  const maxExercises = Math.max(
    TIMING.minExercises,
    Math.min(
      lowZone ? 5 : TIMING.maxExercises, // stima (spec v2 §6.3)
      Math.floor(input.schedule.minutes / TIMING.minutesPerExercise),
    ),
  );
  const order = picks
    .map((_, i) => i)
    .sort((a, b) => Number(isFocus[b]) - Number(isFocus[a]) || a - b);
  let count = 0;
  for (const i of order) {
    if (count >= maxExercises) break;
    sets[i] = start[i] ?? 2;
    if (cost() > budget) {
      sets[i] = 0;
      continue;
    }
    count++;
  }
  if (count === 0 && picks.length > 0) sets[order[0] ?? 0] = start[order[0] ?? 0] ?? 2;

  // 2. Spend the remaining time on a third set, then a fourth for compounds and favored muscles.
  const byImportance = picks
    .map((_, i) => i)
    .sort(
      (a, b) =>
        Number(isFocus[b]) - Number(isFocus[a]) ||
        Number(exercises[b]?.compound) - Number(exercises[a]?.compound) ||
        a - b,
    );
  for (const target of [2, 3, 4]) {
    for (const i of byImportance) {
      const current = sets[i] ?? 0;
      const exercise = exercises[i];
      if (current === 0 || current >= target || !exercise) continue;
      if (target > 2 && target > maxSets(levels[i] ?? 2, exercise, !!isFocus[i], goal)) continue;
      sets[i] = current + 1;
      if (cost() > budget) sets[i] = current;
    }
  }

  // Pairs in alternation sit next to each other; both carry the key of the first one as `group`.
  const items = blocksOf(exercises, sets, goal).flatMap((block) =>
    block.map((i) => {
      const pick = picks[i]!;
      const group = block.length === 2 ? picks[block[0]!]!.key : undefined;
      return { ...pick, sets: sets[i] ?? 0, ...(group && { group }) };
    }),
  );
  return { items, minutes: Math.round(cost(false) / 60) };
}

/**
 * Andrea's rule: the weekly sets of pull exercises are at least those of push exercises. Works on
 * the templates of the week once the exercises are picked, so the one-per-pattern and
 * one-per-chain rules are untouched. First a pull exercise gets one more set (up to its maximum and
 * the time of its session); when none can, a push exercise loses one (never below the starting sets
 * of its level, the non-favored ones first). Stops when nothing changes: nothing to pull with, or
 * only exercises at their limits.
 */
export function balancePull(
  templates: ReadonlyMap<AutoTemplateId, TemplatePlan>,
  split: readonly TemplateId[],
  input: Pick<EngineInput, 'profile' | 'schedule' | 'focus'>,
  catalog: Catalog,
  /** Templates whose sets count in the totals but are never changed (sessions already gone by). */
  fixed: ReadonlySet<AutoTemplateId> = new Set(),
): Map<AutoTemplateId, TemplatePlan> {
  const { goal } = input.profile;
  const favored = new Set(input.focus.flatMap((group) => FOCUS_GROUPS[group]));
  const budget = input.schedule.minutes * 60;
  const teen = isTeen(input.profile.age);
  const exerciseOf = (id: string): Exercise => {
    const exercise = catalog.byId.get(id);
    if (!exercise) throw new Error(`Unknown exercise id "${id}"`);
    return exercise;
  };
  const times = (id: AutoTemplateId) => split.filter((t) => t === id).length;
  const week = new Map(
    [...templates].map(([id, plan]) => [id, plan.items.map((item) => ({ ...item }))]),
  );
  const rows = [...week].flatMap(([id, items]) =>
    items.flatMap((item) => {
      const exercise = exerciseOf(item.exerciseId);
      const zone = balanceZone(exercise);
      if (!zone) return [];
      const level = input.profile.levels[zone];
      const focus = isFavored(exercise, favored);
      return [
        { id, items, item, exercise, zone, level, focus, times: times(id), fixed: fixed.has(id) },
      ];
    }),
  );
  const total = (zone: 'push' | 'pull') =>
    rows.reduce((sum, r) => sum + (r.zone === zone ? r.item.sets * r.times : 0), 0);
  const seconds = (
    items: readonly { exerciseId: string; sets: number; group?: string }[],
    straight = false,
  ) =>
    sessionSeconds(
      items.map((i) => exerciseOf(i.exerciseId)),
      items.map((i) => i.sets),
      goal,
      teen,
      input.schedule.minutes,
      items.map((i) => i.group),
      straight,
    );
  const fits = (row: (typeof rows)[number]) => {
    row.item.sets++;
    const ok = seconds(row.items, !SUPERSET_EXTRA_VOLUME) <= budget;
    row.item.sets--;
    return ok;
  };

  while (total('pull') < total('push')) {
    const grow = rows
      .filter(
        (r) =>
          !r.fixed &&
          r.zone === 'pull' &&
          r.item.sets < maxSets(r.level, r.exercise, r.focus, goal) &&
          fits(r),
      )
      .sort((a, b) => Number(b.focus) - Number(a.focus) || a.item.sets - b.item.sets)[0];
    if (grow) {
      grow.item.sets++;
      continue;
    }
    const trim = rows
      .filter((r) => !r.fixed && r.zone === 'push' && r.item.sets > (r.level === 0 ? 1 : 2))
      .sort((a, b) => Number(a.focus) - Number(b.focus) || b.item.sets - a.item.sets)[0];
    if (!trim) break;
    trim.item.sets--;
  }

  return new Map(
    [...templates].map(([id, plan]) => {
      const items = week.get(id) ?? plan.items;
      return [id, { items, minutes: Math.round(seconds(items) / 60) }];
    }),
  );
}

/**
 * The side an exercise counts for in "pull sets >= push sets": its zone, but a pull-pattern exercise
 * that mainly trains the chest (the straight-arm pullover) counts for neither (Andrea, 2026-12-04).
 */
export function balanceZone(exercise: Exercise): 'push' | 'pull' | undefined {
  const zone = zoneOf(exercise);
  if (zone === 'push') return zone;
  return zone === 'pull' && !exercise.primary.includes('chest') ? zone : undefined;
}

/** A deload session drops one set per exercise, but never below two. */
function deloadSets(sets: number): number {
  return Math.max(Math.min(2, sets), sets - 1);
}

type Own = { reps: Map<string, RepRange>; rest: Map<string, number> };

function customId(weekdayIndex: number): TemplateId {
  return `C${weekdayIndex}` as TemplateId;
}

/** The user's own day as a template. Unknown exercises are skipped. */
function customTemplate(
  day: CustomDay,
  input: Pick<EngineInput, 'swaps' | 'equipment' | 'excluded' | 'schedule' | 'zoneFallback'>,
  catalog: Catalog,
  minor: boolean,
  levels: Record<Zone, ZoneLevel>,
): TemplatePlan & Own {
  const template = customId(day.weekday);
  const items: TemplatePlan['items'] = [];
  const reps = new Map<string, RepRange>();
  const rest = new Map<string, number>();
  const { warmUp, coolDown } = warmCoolSeconds(input.schedule.minutes);
  let seconds = warmUp + coolDown;
  day.items.forEach((item, index) => {
    const key = slotKey(template, index);
    const swapped = catalog.byId.get(input.swaps[key] ?? '');
    // Under 14 nothing is weighted: such an entry gives way to the first bodyweight exercise of its pattern.
    const forbidden = (e: Exercise | undefined) =>
      !!e &&
      (input.zoneFallback
        ? // Pair plan: the full rules of the person, not only "nothing weighted under 14".
          !allowed(e, { level: levels[zoneOf(e)], minor })
        : minor && e.type === 'weighted');
    let exercise = swapped && !forbidden(swapped) ? swapped : catalog.byId.get(item.exerciseId);
    if (exercise && input.zoneFallback && forbidden(exercise)) {
      // The owner's exercise is above the partner: the same pattern at their level, then another
      // pattern of the zone, and when nothing fits the slot is left out (a `dropped` notice).
      const taken = new Set(items.map((i) => i.exerciseId));
      const takenPatterns = new Set(items.map((i) => i.pattern));
      const pool = catalog.list.filter((e) => !taken.has(e.id) && !input.excluded[e.id]);
      const own = exercise.patterns[0];
      const zone = zoneOf(exercise);
      const find = (p: PatternId) =>
        candidates(p, input.equipment, pool, new Set(), {
          level: levels[zoneOfPattern(p)],
          minor,
        })[0];
      exercise =
        (own ? find(own) : undefined) ??
        PATTERN_IDS.filter((p) => zoneOfPattern(p) === zone && p !== own && !takenPatterns.has(p))
          .map(find)
          .find(Boolean);
    } else if (exercise && forbidden(exercise)) {
      const taken = new Set(items.map((i) => i.exerciseId));
      const pool = catalog.list.filter((e) => !taken.has(e.id) && !input.excluded[e.id]);
      const own = exercise.patterns[0];
      exercise = own && candidates(own, input.equipment, pool, new Set(), { level: 1, minor })[0];
    }
    const pattern = exercise?.patterns[0];
    if (!exercise || !pattern) return;
    items.push({ key, pattern, exerciseId: exercise.id, sets: item.sets });
    const range = { min: item.repsMin, max: item.repsMax, target: item.repsMax };
    reps.set(key, range);
    rest.set(key, item.rest);
    seconds +=
      item.sets * setSeconds(exercise, range.target) +
      (item.sets - 1) * item.rest +
      TIMING.transition;
  });
  return { items, minutes: Math.round(seconds / 60), reps, rest };
}

/**
 * The slot with its easier variant when the user chose one for a session on (see `EasierSwap`):
 * only from that session on, until the original comes back. Kept as it was when the easier one
 * is already in the session or cannot be done.
 */
function easierSwapped<T extends { exerciseId: string }>(
  item: T,
  sessionId: IsoDate,
  items: readonly { exerciseId: string }[],
  input: Pick<EngineInput, 'easierSwaps' | 'equipment' | 'excluded'>,
  catalog: Catalog,
): T {
  const swap = input.easierSwaps?.find(
    (w) =>
      w.exerciseId === item.exerciseId &&
      sessionId >= w.from &&
      (w.until === undefined || sessionId <= w.until),
  );
  const easier = swap && catalog.byId.get(swap.easierId);
  if (
    !easier ||
    input.excluded[easier.id] ||
    !hasEquipment(easier, input.equipment) ||
    items.some((other) => other.exerciseId === easier.id)
  )
    return item;
  return { ...item, exerciseId: easier.id };
}

/**
 * Builds the whole plan: one session per training day for the length of the
 * schedule, rotating through the templates of the split. With a personal plan
 * the training days and exercises are the user's own.
 */
export function buildPlan(input: EngineInput, catalog: Catalog): Plan {
  const { schedule, profile } = input;
  if (canPlan(input) !== 'ok') return { sessions: [], split: [], templates: {} };
  const custom = input.planMode === 'custom';
  const days = custom
    ? input.customPlan.map((day) => day.weekday).sort((a, b) => a - b)
    : [...schedule.days].sort((a, b) => a - b);
  const split: readonly TemplateId[] = custom
    ? days.map(customId)
    : (SPLITS[Math.min(7, Math.max(1, days.length))] ?? []);

  const templates: Partial<Record<TemplateId, TemplatePlan>> = {};
  // Templates depend on the zone levels, which can change after a level-up (cached per level set).
  const byLevels = new Map<string, Map<AutoTemplateId, TemplatePlan>>();
  const autoTemplate = (template: AutoTemplateId, levels: typeof profile.levels): TemplatePlan => {
    const key = JSON.stringify(levels);
    let week = byLevels.get(key);
    if (!week) {
      const leveled = { ...input, profile: { ...profile, levels } };
      const built = new Map(
        [...new Set(split as readonly AutoTemplateId[])].map((id) => [
          id,
          fitToTime(fillTemplate(id, leveled, catalog), leveled, catalog),
        ]),
      );
      week = balancePull(built, split, leveled, catalog);
      byLevels.set(key, week);
    }
    return week.get(template) ?? { items: [], minutes: 0 };
  };
  const own: Partial<Record<TemplateId, Own>> = {};
  if (custom) {
    for (const day of input.customPlan) {
      const built = customTemplate(
        day,
        input,
        catalog,
        profile.age !== null && profile.age < 14,
        levelsAt(profile, ''),
      );
      const id = customId(day.weekday);
      own[id] = built;
      templates[id] = { items: built.items, minutes: built.minutes };
    }
  } else {
    for (const template of new Set(split as readonly AutoTemplateId[])) {
      templates[template] = autoTemplate(template, levelsAt(profile, ''));
    }
  }

  const block = schedule.deload ? BLOCK_WITH_DELOAD : BLOCK_WITHOUT_DELOAD;
  const shifts = input.shifts.filter((shift) => shift.at && shift.days);
  const sessions: Session[] = [];

  for (let offset = 0; offset < schedule.weeks * 7; offset++) {
    const id = addDays(schedule.start, offset);
    if (!days.includes(weekday(id))) continue;

    const template = custom ? customId(weekday(id)) : split[sessions.length % split.length];
    const templatePlan =
      template && !custom
        ? autoTemplate(template as AutoTemplateId, levelsAt(profile, id))
        : template && templates[template];
    if (!template || !templatePlan || templatePlan.items.length === 0) continue;

    const week = Math.floor(offset / 7);
    const phase = block[week % block.length];
    const deload = phase === 'deload';
    const shift = shifts.reduce((total, s) => total + (id >= s.at ? s.days : 0), 0);

    sessions.push({
      id,
      date: shift ? addDays(id, shift) : id,
      shift,
      week,
      template,
      deload,
      rir: typeof phase === 'number' ? phase : DELOAD_RIR,
      minutes: templatePlan.minutes,
      items: templatePlan.items.map((planned) => {
        const item = easierSwapped(planned, id, templatePlan.items, input, catalog);
        const exercise = catalog.byId.get(item.exerciseId);
        if (!exercise) throw new Error(`Unknown exercise id "${item.exerciseId}"`);
        const mine = own[template];
        return {
          ...item,
          sets: deload ? deloadSets(item.sets) : item.sets,
          reps: teenRange(
            mine?.reps.get(item.key) ?? repRange(exercise, profile.goal),
            exercise,
            isTeen(profile.age),
          ),
          rest: mine?.rest.get(item.key) ?? restSeconds(exercise, profile.goal),
        };
      }),
    });
  }

  return { sessions, split, templates };
}

export type Phase = 'intro' | 'working' | 'peak' | 'deload';

/** The phase of the block a session belongs to, derived from its prescribed effort. */
export function sessionPhase(session: Pick<Session, 'deload' | 'rir'>): Phase {
  if (session.deload) return 'deload';
  if (session.rir >= 3) return 'intro';
  return session.rir === 2 ? 'working' : 'peak';
}

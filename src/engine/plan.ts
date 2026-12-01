import type { Exercise, MuscleId, PatternId } from '@/data/schema';

import {
  BLOCK_WITH_DELOAD,
  BLOCK_WITHOUT_DELOAD,
  DELOAD_RIR,
  FOCUS_GROUPS,
  FOCUS_PATTERNS,
  FOCUS_REPLACEABLE,
  GOALS,
  PATTERN_FALLBACKS,
  SPLITS,
  TEMPLATES,
  TIMING,
} from './constants';
import { addDays, weekday } from './dates';
import { hasEquipment } from './equipment';
import type {
  AutoTemplateId,
  Catalog,
  CustomDay,
  EngineInput,
  Goal,
  OwnedEquipment,
  Plan,
  RepRange,
  Session,
  SlotKey,
  SlotPick,
  TemplateId,
  TemplatePlan,
} from './types';

export function slotKey(template: TemplateId, index: number): SlotKey {
  return `${template}|${index}`;
}

/** Target, minimum and maximum reps of an exercise for a goal. */
export function repRange(exercise: Exercise, goal: Goal): RepRange {
  if (exercise.repRange) return exercise.repRange;
  return exercise.compound ? GOALS[goal].compound : GOALS[goal].isolation;
}

/** Rest between sets, in seconds. */
export function restSeconds(exercise: Exercise, goal: Goal): number {
  return exercise.compound ? GOALS[goal].restCompound : GOALS[goal].restIsolation;
}

/** Estimated duration of one working set, in seconds. */
export function setSeconds(exercise: Exercise, reps: number): number {
  const work =
    exercise.type === 'timed'
      ? exercise.baseline * TIMING.holdFraction
      : reps * TIMING.secondsPerRep;
  return (work + TIMING.setOverhead) * (exercise.unilateral ? 2 : 1);
}

/**
 * Exercises that can fill a pattern with the owned equipment, in order of
 * preference: those whose primary muscle is favored, then weighted ones,
 * then dataset order.
 */
export function candidates(
  pattern: PatternId,
  owned: OwnedEquipment,
  pool: readonly Exercise[],
  favored: ReadonlySet<MuscleId> = new Set(),
): Exercise[] {
  const rank = (e: Exercise) => Number(!isFavored(e, favored)) * 2 + Number(e.type !== 'weighted');
  return pool
    .filter((e) => e.patterns.includes(pattern) && hasEquipment(e, owned))
    .sort((a, b) => rank(a) - rank(b));
}

function isFavored(exercise: Exercise, favored: ReadonlySet<MuscleId>): boolean {
  return exercise.primary.some((m) => favored.has(m));
}

/** Picks one exercise per slot of a template. Slots nothing fits are dropped. */
export function fillTemplate(
  template: AutoTemplateId,
  input: Pick<EngineInput, 'equipment' | 'swaps' | 'excluded' | 'focus'>,
  catalog: Catalog,
): SlotPick[] {
  const pool = catalog.list.filter((e) => !input.excluded[e.id]);
  const { slots, variant } = TEMPLATES[template];
  const used = new Set<string>();
  const picks: SlotPick[] = [];
  const favored = new Set(input.focus.flatMap((group) => FOCUS_GROUPS[group]));
  const focusPatterns = input.focus.flatMap((group) => FOCUS_PATTERNS[group]);
  // One minor slot per session goes to a favored group, rotating with the day.
  const replaced = FOCUS_REPLACEABLE.map(([pattern, group]) =>
    input.focus.includes(group) ? -1 : slots.indexOf(pattern),
  ).find((i) => i >= 0);

  slots.forEach((slot, index) => {
    const key = slotKey(template, index);
    let pattern = slot;
    let options = candidates(pattern, input.equipment, pool, favored);
    if (index === replaced) {
      for (let k = 0; k < focusPatterns.length; k++) {
        const next = focusPatterns[(variant + k) % focusPatterns.length];
        const found = next && candidates(next, input.equipment, pool, favored);
        if (found?.some((e) => !used.has(e.id)) && next) {
          pattern = next;
          options = found;
          break;
        }
      }
    }
    const fallback = PATTERN_FALLBACKS[pattern];
    if (options.length === 0 && fallback) {
      pattern = fallback;
      options = candidates(pattern, input.equipment, pool, favored);
    }
    if (options.length === 0) return;

    let pick: Exercise | undefined;

    // A swap chosen by the user wins as long as it is still doable.
    const swapId = input.swaps[key];
    const swap = swapId === undefined ? undefined : catalog.byId.get(swapId);
    if (
      swap &&
      hasEquipment(swap, input.equipment) &&
      !used.has(swap.id) &&
      !input.excluded[swap.id]
    ) {
      pick = swap;
    }

    if (!pick) {
      const free = options.filter((e) => !used.has(e.id));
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
    picks.push({ key, pattern, exerciseId: pick.id });
  });

  return picks;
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
  const firstHeavy = exercises.findIndex((e) => e.type === 'weighted' && e.compound);

  const cost = (): number => {
    let seconds: number = TIMING.warmUp;
    exercises.forEach((exercise, i) => {
      const n = sets[i] ?? 0;
      if (n === 0) return;
      const perSet = setSeconds(exercise, repRange(exercise, goal).target);
      seconds += n * perSet + (n - 1) * restSeconds(exercise, goal) + TIMING.transition;
      if (i === firstHeavy) seconds += TIMING.rampUp;
    });
    return seconds;
  };

  // 1. Keep as many exercises as fit with two sets each, most important first.
  const maxExercises = Math.max(
    TIMING.minExercises,
    Math.min(TIMING.maxExercises, Math.floor(input.schedule.minutes / TIMING.minutesPerExercise)),
  );
  const order = picks
    .map((_, i) => i)
    .sort((a, b) => Number(isFocus[b]) - Number(isFocus[a]) || a - b);
  let count = 0;
  for (const i of order) {
    if (count >= maxExercises) break;
    sets[i] = 2;
    if (cost() > budget) {
      sets[i] = 0;
      continue;
    }
    count++;
  }
  if (count === 0 && picks.length > 0) sets[order[0] ?? 0] = 2;

  // 2. Spend the remaining time on a third set, then a fourth for compounds and favored muscles.
  const byImportance = picks
    .map((_, i) => i)
    .sort(
      (a, b) =>
        Number(isFocus[b]) - Number(isFocus[a]) ||
        Number(exercises[b]?.compound) - Number(exercises[a]?.compound) ||
        a - b,
    );
  for (const target of [3, 4]) {
    for (const i of byImportance) {
      const current = sets[i] ?? 0;
      if (current === 0 || current >= target) continue;
      if (target === 4 && (!(exercises[i]?.compound || isFocus[i]) || goal === 'endurance'))
        continue;
      sets[i] = current + 1;
      if (cost() > budget) sets[i] = current;
    }
  }

  return {
    items: picks
      .map((pick, i) => ({ ...pick, sets: sets[i] ?? 0 }))
      .filter((item) => item.sets > 0),
    minutes: Math.round(cost() / 60),
  };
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
  input: Pick<EngineInput, 'swaps'>,
  catalog: Catalog,
): TemplatePlan & Own {
  const template = customId(day.weekday);
  const items: TemplatePlan['items'] = [];
  const reps = new Map<string, RepRange>();
  const rest = new Map<string, number>();
  let seconds: number = TIMING.warmUp;
  day.items.forEach((item, index) => {
    const key = slotKey(template, index);
    const swapped = catalog.byId.get(input.swaps[key] ?? '');
    const exercise = swapped ?? catalog.byId.get(item.exerciseId);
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
 * Builds the whole plan: one session per training day for the length of the
 * schedule, rotating through the templates of the split. With a personal plan
 * the training days and exercises are the user's own.
 */
export function buildPlan(input: EngineInput, catalog: Catalog): Plan {
  const { schedule, profile } = input;
  const custom = input.planMode === 'custom';
  const days = custom
    ? input.customPlan.map((day) => day.weekday).sort((a, b) => a - b)
    : [...schedule.days].sort((a, b) => a - b);
  const split: readonly TemplateId[] = custom
    ? days.map(customId)
    : (SPLITS[Math.min(7, Math.max(1, days.length))] ?? []);

  const templates: Partial<Record<TemplateId, TemplatePlan>> = {};
  const own: Partial<Record<TemplateId, Own>> = {};
  if (custom) {
    for (const day of input.customPlan) {
      const built = customTemplate(day, input, catalog);
      const id = customId(day.weekday);
      own[id] = built;
      templates[id] = { items: built.items, minutes: built.minutes };
    }
  } else {
    for (const template of new Set(split as readonly AutoTemplateId[])) {
      templates[template] = fitToTime(fillTemplate(template, input, catalog), input, catalog);
    }
  }

  const block = schedule.deload ? BLOCK_WITH_DELOAD : BLOCK_WITHOUT_DELOAD;
  const shifts = input.shifts.filter((shift) => shift.at && shift.days);
  const sessions: Session[] = [];

  for (let offset = 0; offset < schedule.weeks * 7; offset++) {
    const id = addDays(schedule.start, offset);
    if (!days.includes(weekday(id))) continue;

    const template = custom ? customId(weekday(id)) : split[sessions.length % split.length];
    const templatePlan = template && templates[template];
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
      items: templatePlan.items.map((item) => {
        const exercise = catalog.byId.get(item.exerciseId);
        if (!exercise) throw new Error(`Unknown exercise id "${item.exerciseId}"`);
        const mine = own[template];
        return {
          ...item,
          sets: deload ? deloadSets(item.sets) : item.sets,
          reps: mine?.reps.get(item.key) ?? repRange(exercise, profile.goal),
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

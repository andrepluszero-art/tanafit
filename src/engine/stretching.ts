import type { MuscleId } from '@/data/schema';
import { type Stretch, STRETCHES } from '@/data/stretches';

import { WARM_COOL } from './constants';
import type { Catalog, LoadedSession } from './types';

/**
 * The shortest warm-up and cool-down, in seconds. They are outside the minutes chosen for the
 * training, so the budget does not matter: the parameter stays for the callers that pass it.
 */
export function warmCoolSeconds(_budgetMinutes?: number): { warmUp: number; coolDown: number } {
  return { warmUp: WARM_COOL.minSeconds, coolDown: WARM_COOL.minSeconds };
}

/**
 * One timed step of a warm-up, a cool-down or a stretching routine. `seconds` is the time of this
 * step only: a move done one side at a time is two consecutive steps, left then right, each with its
 * whole time. `reverse`: the direction is reversed halfway through.
 */
export type GuidedStep = {
  stretchId: string;
  seconds: number;
  side?: 'left' | 'right';
  reverse: boolean;
};

export type WarmUpMove = GuidedStep;

export type LightSet = { exerciseId: string; reps?: number; seconds?: number; weight?: number };

export type CoolDownStretch = GuidedStep;

/** The steps of one move: a single one, or left then right when it is done one side at a time. */
function stepsOf(stretch: Stretch, seconds: number): GuidedStep[] {
  const reverse = stretch.reverses;
  if (!stretch.unilateral) return [{ stretchId: stretch.id, seconds, reverse }];
  return [
    { stretchId: stretch.id, seconds, side: 'left', reverse },
    { stretchId: stretch.id, seconds, side: 'right', reverse },
  ];
}

/**
 * One session with the items of all the given ones (the first gives the rest): the warm-up moves
 * and the cool-down stretches of a pair are worked out on it, so they cover both people. The light
 * set stays that of the first session's first exercise.
 */
export function mergeSessions(first: LoadedSession, ...others: LoadedSession[]): LoadedSession {
  if (others.length === 0) return first;
  return { ...first, items: [first, ...others].flatMap((s) => s.items) };
}

const MOBILITY = STRETCHES.filter((s) => s.kind === 'mobility');

/** The light set of the first exercise: half the reps or seconds (rounded up), a lighter weight. */
function lightSetOf(session: LoadedSession): LightSet | null {
  const first = session.items[0];
  if (!first) return null;
  const p = first.prescription;
  const exerciseId = first.exerciseId;
  if (p.type === 'timed') return { exerciseId, seconds: Math.ceil(p.seconds / 2) };
  if (p.type === 'reps') return { exerciseId, reps: Math.ceil(p.reps / 2) };
  const ramp = p.warmup?.[0];
  if (ramp) return { exerciseId, weight: ramp.weight, reps: ramp.reps };
  const light = p.options.filter((w) => w >= p.weight / 2);
  const weight = light.length > 0 ? Math.min(...light) : (p.options[0] ?? p.weight);
  return { exerciseId, weight, reps: Math.ceil(p.reps / 2) };
}

/**
 * Chooses the length of a list of moves so that it takes between `min` and `max` seconds, `extra`
 * (the light set) included. Too long: every move is shortened by the same amount down to `floor`,
 * then the least important (the last) are left out. Too short: every move is lengthened by the same
 * amount up to `ceil`, then `fillers` are added in order, never repeating one.
 */
function fitSteps(
  list: readonly Stretch[],
  fillers: readonly Stretch[],
  { base, floor, ceil, extra }: { base: number; floor: number; ceil: number; extra: number },
): GuidedStep[] {
  const { minSeconds, maxSeconds } = WARM_COOL;
  const total = (moves: readonly Stretch[], seconds: number) =>
    extra + guidedSeconds(moves.flatMap((m) => stepsOf(m, seconds)));
  let chosen = [...list];
  let seconds = base;
  if (total(chosen, base) > maxSeconds) {
    for (let n = chosen.length; n >= 0; n--) {
      const part = chosen.slice(0, n);
      let s = base;
      while (s > floor && total(part, s) > maxSeconds) s--;
      if (n === 0 || total(part, s) <= maxSeconds) {
        chosen = part;
        seconds = s;
        break;
      }
    }
  } else if (total(chosen, base) < minSeconds) {
    while (seconds < ceil && total(chosen, seconds) < minSeconds) seconds++;
    for (const filler of fillers) {
      if (total(chosen, seconds) >= minSeconds) break;
      if (chosen.some((m) => m.id === filler.id)) continue;
      if (total([...chosen, filler], seconds) <= maxSeconds) chosen.push(filler);
    }
  }
  return chosen.flatMap((m) => stepsOf(m, seconds));
}

/**
 * Warm-up of a session (spec v2 §7.5): dynamic moves for the movement patterns, then one light set
 * of the first exercise. It is outside the training minutes: 5 minutes at least and 8 at most,
 * preparations, pauses between sides and the light set included.
 */
export function buildWarmUp(
  session: LoadedSession,
  catalog: Catalog,
  _budgetMinutes?: number,
): { moves: WarmUpMove[]; lightSet: LightSet | null } {
  const lightSet = lightSetOf(session);
  // Every pattern of the session: that of the slot and those of the exercise that fills it. A pattern
  // already covered by a move chosen before does not need another one.
  const used = new Set<string>();
  const covered = new Set<string>();
  for (const item of session.items) {
    const own = catalog.byId.get(item.exerciseId)?.patterns ?? [];
    for (const pattern of new Set<string>([item.pattern, ...own])) {
      if (covered.has(pattern)) continue;
      const move = MOBILITY.find((m) => m.targets.some((t) => t === pattern));
      if (!move) continue;
      used.add(move.id);
      for (const target of move.targets) covered.add(target);
    }
  }
  const general = [
    ...MOBILITY.filter((m) => m.targets.length === 0),
    ...MOBILITY.filter((m) => m.targets.length > 0),
  ];
  const moves = fitSteps(
    [...used].flatMap((id) => MOBILITY.filter((m) => m.id === id)),
    general,
    {
      base: WARM_COOL.moveSeconds,
      floor: WARM_COOL.moveMinSeconds,
      ceil: WARM_COOL.moveMaxSeconds,
      extra: lightSet ? WARM_COOL.lightSetSeconds : 0,
    },
  );
  return { moves, lightSet };
}

/** Seconds of a warm-up: the moves with their preparations, and the light set. */
export function warmUpSeconds(session: LoadedSession, catalog: Catalog): number {
  const { moves, lightSet } = buildWarmUp(session, catalog);
  return guidedSeconds(moves) + (lightSet ? WARM_COOL.lightSetSeconds : 0);
}

/**
 * Cool-down of a session (spec v2 §7.5): one static stretch per primary muscle worked, the most
 * worked first (ties by dataset order of the stretch). It is outside the training minutes: 5
 * minutes at least and 8 at most, preparations and pauses between sides included.
 */
export function buildCoolDown(
  session: LoadedSession,
  catalog: Catalog,
  _budgetMinutes?: number,
): CoolDownStretch[] {
  const setsOf = new Map<MuscleId, number>();
  for (const item of session.items) {
    for (const muscle of catalog.byId.get(item.exerciseId)?.primary ?? []) {
      setsOf.set(muscle, (setsOf.get(muscle) ?? 0) + item.sets);
    }
  }
  const ranked = [...setsOf]
    .flatMap(([muscle, sets]) => {
      const index = STRETCHES.findIndex((s) => s.kind === 'stretch' && s.targets.includes(muscle));
      return index < 0 ? [] : [{ index, sets }];
    })
    .sort((a, b) => b.sets - a.sets || a.index - b.index);
  const list: Stretch[] = [];
  for (const { index } of ranked) {
    const stretch = STRETCHES[index];
    if (stretch && !list.includes(stretch)) list.push(stretch);
  }
  return fitSteps(
    list,
    STRETCHES.filter((s) => s.kind === 'stretch'),
    {
      base: WARM_COOL.stretchSeconds,
      floor: WARM_COOL.stretchMinSeconds,
      ceil: WARM_COOL.stretchMaxSeconds,
      extra: 0,
    },
  );
}

/** Seconds of a cool-down: the stretches with their preparations and side pauses. */
export function coolDownSeconds(session: LoadedSession, catalog: Catalog): number {
  return guidedSeconds(buildCoolDown(session, catalog));
}

/**
 * The "stretching only" routine for rest days: every mobility move (35 s each, per side when unilateral), then every static
 * stretch (30 s, twice that and per side when unilateral), in dataset order.
 */
export function buildStretchOnly(): CoolDownStretch[] {
  return [
    ...STRETCHES.filter((s) => s.kind === 'mobility').flatMap((s) =>
      stepsOf(s, WARM_COOL.moveSeconds),
    ),
    ...STRETCHES.filter((s) => s.kind === 'stretch').flatMap((s) =>
      stepsOf(s, WARM_COOL.stretchSeconds),
    ),
  ];
}

/**
 * Seconds a list of guided steps takes: the time of each step, the preparation (`prepSeconds`) of
 * every move, and the short pause (`sideSwitchSeconds`) before the right side of a move.
 */
export function guidedSeconds(
  steps: readonly { seconds: number; side?: 'left' | 'right' }[],
): number {
  return steps.reduce(
    (sum, step) =>
      sum +
      step.seconds +
      (step.side === 'right' ? WARM_COOL.sideSwitchSeconds : WARM_COOL.prepSeconds),
    0,
  );
}

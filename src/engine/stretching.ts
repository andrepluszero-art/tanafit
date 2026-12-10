import type { MuscleId } from '@/data/schema';
import { type Stretch, STRETCHES } from '@/data/stretches';

import { WARM_COOL } from './constants';
import type { Catalog, LoadedSession } from './types';

/** Warm-up and cool-down seconds inside a session budget: 3 + 3 minutes up to 30, 5 + 5 above. */
export function warmCoolSeconds(budgetMinutes: number): { warmUp: number; coolDown: number } {
  const seconds = budgetMinutes <= WARM_COOL.shortMaxMinutes ? WARM_COOL.short : WARM_COOL.long;
  return { warmUp: seconds, coolDown: seconds };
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
 * Warm-up of a session (spec v2 §7.5): one dynamic move per movement pattern in slot order, then one
 * light set of the first exercise. The light set takes its time out of the warm-up; moves never
 * repeat and never exceed what is left.
 */
export function buildWarmUp(
  session: LoadedSession,
  _catalog: Catalog,
  budgetMinutes: number,
): { moves: WarmUpMove[]; lightSet: LightSet | null } {
  const lightSet = lightSetOf(session);
  const time = warmCoolSeconds(budgetMinutes).warmUp - (lightSet ? WARM_COOL.lightSetSeconds : 0);
  const { moveSeconds } = WARM_COOL;

  const used = new Set<string>();
  for (const item of session.items) {
    const move = MOBILITY.find((m) => m.targets.some((t) => t === item.pattern));
    if (move) used.add(move.id);
  }
  // Every move also costs its preparation, and a move per side costs both sides.
  const moves: WarmUpMove[] = [];
  for (const id of used) {
    const move = MOBILITY.find((m) => m.id === id);
    const added = move ? stepsOf(move, moveSeconds) : [];
    if (guidedSeconds(moves) + guidedSeconds(added) <= time) moves.push(...added);
  }
  let left = time - guidedSeconds(moves);
  const general = [
    ...MOBILITY.filter((m) => m.targets.length === 0),
    ...MOBILITY.filter((m) => m.targets.length > 0),
  ].filter((m) => !used.has(m.id));
  for (const move of general) {
    const added = stepsOf(move, moveSeconds);
    const cost = guidedSeconds(added);
    if (left < cost) continue;
    moves.push(...added);
    left -= cost;
  }
  return { moves, lightSet };
}

/**
 * Cool-down of a session (spec v2 §7.5): one static stretch per primary muscle worked, the most
 * worked first (ties by dataset order of the stretch), 30 s each and twice that when done per side,
 * plus the preparation of each one.
 * Stretches never repeat; it stops before the time runs out and does not pad.
 */
export function buildCoolDown(
  session: LoadedSession,
  catalog: Catalog,
  budgetMinutes: number,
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

  const result: CoolDownStretch[] = [];
  let left = warmCoolSeconds(budgetMinutes).coolDown;
  for (const { index } of ranked) {
    const stretch = STRETCHES[index];
    if (!stretch || result.some((r) => r.stretchId === stretch.id)) continue;
    const added = stepsOf(stretch, WARM_COOL.stretchSeconds);
    const cost = guidedSeconds(added);
    if (cost > left) break;
    result.push(...added);
    left -= cost;
  }
  return result;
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

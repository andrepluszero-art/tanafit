import { zoneOf } from '@/data';
import type { Exercise } from '@/data/schema';

import { TIMING } from './constants';
import type { Goal } from './types';

/**
 * Alternating sets ("serie alternate", also called supersets): two exercises that do not use the
 * same muscles are done one set after the other (A1, A2, A1, A2...) instead of all the sets of one
 * and then all the sets of the other. Same strength, endurance and hypertrophy for the same volume
 * in about half the time (Zhang, Weakley, Garcia-Ramos et al. 2025, PMC12011898), as long as the
 * pair does not compete for a muscle. Pure functions, used by the plan builder and by the screens.
 */

/** What the pairing needs of an exercise. */
export type Pairable = Pick<
  Exercise,
  'primary' | 'secondary' | 'patterns' | 'type' | 'compound' | 'equipment'
>;

type Side = 'push' | 'pull' | 'lower' | 'core';

function sideOf(exercise: Pairable): Side {
  const zone = zoneOf(exercise as Exercise);
  return zone === 'legs' || zone === 'posterior' ? 'lower' : zone;
}

/**
 * Heavy weighted compound lifts are not alternated when the goal is strength: a 2024 study (JSCR)
 * finds a small disadvantage in maximal strength for big, heavy multi-joint exercises done in
 * alternation. The other goals do not need that extra recovery.
 */
export function staysStraight(exercise: Pairable, goal: Goal): boolean {
  return goal === 'strength' && exercise.type === 'weighted' && exercise.compound;
}

/**
 * Exercises that load the spine under weight: weighted compound lifts of the legs and the back of
 * the body (squats, deadlifts, swings, lunges, hip thrusts) and the standing overhead presses
 * (the seated ones need a bench or a box). A core exercise never goes next to them: a plank or a
 * side bridge between two heavy lifts would be done on a tired, loaded trunk.
 */
export function loadsSpine(exercise: Pairable): boolean {
  if (exercise.type !== 'weighted' || !exercise.compound) return false;
  const zone = sideOf(exercise);
  if (zone === 'lower') return true;
  const seated = exercise.equipment.every((set) => set.includes('bench') || set.includes('box'));
  return exercise.patterns.includes('push_vertical') && !seated;
}

/**
 * Rank of a pair, lower is better: push with pull, then lower body with upper body, then core with
 * anything; -1 when the two should not be alternated. They never share a primary muscle, and the
 * primary muscle of one is not a main secondary of the other (bench press and triceps extension).
 */
function score(a: Pairable, b: Pairable): number {
  const shares = (x: Pairable, y: Pairable) => x.primary.some((m) => y.primary.includes(m));
  const loads = (x: Pairable, y: Pairable) => x.primary.some((m) => y.secondary.includes(m));
  if (shares(a, b) || loads(a, b) || loads(b, a)) return -1;
  const [sa, sb] = [sideOf(a), sideOf(b)];
  if (sa === 'core' && sb === 'core') return -1;
  if ((sa === 'core' && loadsSpine(b)) || (sb === 'core' && loadsSpine(a))) return -1;
  if ((sa === 'push' && sb === 'pull') || (sa === 'pull' && sb === 'push')) return 0;
  if (sa === 'core' || sb === 'core') return 2;
  return (sa === 'lower') !== (sb === 'lower') ? 1 : -1;
}

/**
 * The blocks of a session, as indexes in the order given: a block of two is done in alternation, a
 * block of one is done in a row. Greedy, in session order: each exercise takes the best partner
 * after it. Exercises that cannot be paired well stay alone. A core exercise is never moved before
 * a spine-loading lift: it pairs only when no such lift comes after the pair's first position, so
 * otherwise it stays alone at its own place.
 */
export function pairBlocks(exercises: readonly Pairable[], goal: Goal): number[][] {
  const taken = new Set<number>();
  const blocks: number[][] = [];
  exercises.forEach((exercise, i) => {
    if (taken.has(i)) return;
    taken.add(i);
    let best = -1;
    let bestScore = Infinity;
    if (!staysStraight(exercise, goal)) {
      for (let j = i + 1; j < exercises.length; j++) {
        const other = exercises[j];
        if (taken.has(j) || !other || staysStraight(other, goal)) continue;
        if (
          (sideOf(exercise) === 'core' || sideOf(other) === 'core') &&
          exercises.some((x, k) => k > i && loadsSpine(x))
        )
          continue;
        const s = score(exercise, other);
        if (s >= 0 && s < bestScore) {
          best = j;
          bestScore = s;
        }
      }
    }
    if (best >= 0) taken.add(best);
    blocks.push(best >= 0 ? [i, best] : [i]);
  });
  return blocks;
}

/** One exercise of a block, as the time model sees it. */
export type BlockSide = { sets: number; setSeconds: number; rest: number };

/**
 * Seconds to wait after a set of the second exercise before the first one is done again, so that
 * each muscle rests at least its planned rest: the first one rests `switch + second set + wait`,
 * the second one rests `wait + first set + switch`.
 */
export function returnWait(a: BlockSide, b: BlockSide): number {
  const s = TIMING.supersetSwitch;
  return Math.max(0, a.rest - b.setSeconds - s, b.rest - a.setSeconds - s);
}

/**
 * Seconds of rest after a set of an exercise of a pair. After the first exercise: the short
 * switch. After the second: the wait that keeps the planned rest of both. Once the other exercise
 * has no sets left (done or skipped) the exercise goes on with its normal rest.
 */
export function restAfterSet(
  position: 0 | 1,
  a: BlockSide,
  b: BlockSide,
  otherLeft: boolean,
): number {
  if (!otherLeft) return (position === 0 ? a : b).rest;
  return position === 0 ? TIMING.supersetSwitch : returnWait(a, b);
}

/** When a set ended and how long its exercise must rest after it. */
export type LastSet = { at: number; rest: number };

/**
 * Seconds still to wait before a set, measured on the clock: the rest planned after the last set of
 * the exercise (or of the person), minus what already passed. Zero when there is nothing to wait.
 */
export function restLeft(last: LastSet | undefined, now: number): number {
  return last ? Math.max(0, Math.ceil(last.rest - (now - last.at) / 1000)) : 0;
}

/**
 * Seconds to wait before going to the other exercise of a pair, on real time: that exercise must
 * have rested its planned time since its own last set (`mateLast`, at the time of the call). Going
 * from the first to the second exercise there is also the short switch.
 */
export function restBeforeMate(
  position: 0 | 1,
  mateLast: LastSet | undefined,
  now: number,
): number {
  const left = restLeft(mateLast, now);
  return position === 0 ? Math.max(TIMING.supersetSwitch, left) : left;
}

/** Seconds of a block of two exercises done in alternation: sets, switches and waits, no set-up. */
export function alternatingSeconds(a: BlockSide, b: BlockSide): number {
  const rounds = Math.min(a.sets, b.sets);
  if (rounds === 0) return 0;
  const wait = returnWait(a, b);
  const s = TIMING.supersetSwitch;
  let seconds = rounds * (a.setSeconds + s + b.setSeconds) + (rounds - 1) * wait;
  const extra = a.sets - b.sets;
  if (extra !== 0) {
    // The one with more sets goes on alone, with its normal rest.
    const lone = extra > 0 ? a : b;
    const left = Math.abs(extra);
    const first = extra > 0 ? Math.max(0, a.rest - b.setSeconds - s) : b.rest;
    seconds += first + left * lone.setSeconds + (left - 1) * lone.rest;
  }
  return seconds;
}

/** The item done in alternation with the one at `index` (same `group`), or undefined when it is done in a row. */
export function mateIndex(items: readonly { group?: string }[], index: number): number | undefined {
  const group = items[index]?.group;
  if (group === undefined) return undefined;
  const mate = items.findIndex((item, i) => i !== index && item.group === group);
  return mate === -1 ? undefined : mate;
}

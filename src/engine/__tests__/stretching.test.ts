import { describe, expect, it } from 'vitest';

import { STRETCHES } from '@/data/stretches';

import {
  buildCoolDown,
  buildStretchOnly,
  buildWarmUp,
  guidedSeconds,
  warmCoolSeconds,
} from '../stretching';
import type { LoadedItem, LoadedSession, Prescription } from '../types';
import { catalog } from './helpers';

const reps = (n: number): Prescription => ({ type: 'reps', reps: n, capacity: n, edited: false });

function item(exerciseId: string, sets: number, prescription: Prescription = reps(10)): LoadedItem {
  const exercise = catalog.byId.get(exerciseId);
  if (!exercise) throw new Error(`Unknown exercise ${exerciseId}`);
  return {
    key: 'FA|0',
    pattern: exercise.patterns[0] ?? 'core',
    exerciseId,
    sets,
    reps: { min: 8, target: 10, max: 12 },
    rest: 60,
    prescription,
  };
}

function session(items: LoadedItem[]): LoadedSession {
  return {
    id: '2026-10-12',
    date: '2026-10-12',
    shift: 0,
    week: 0,
    template: 'FA',
    deload: false,
    rir: 2,
    minutes: 45,
    items,
  };
}

const weighted = (
  patch: Partial<Extract<Prescription, { type: 'weighted' }>> = {},
): Prescription => ({
  type: 'weighted',
  weight: 20,
  reps: 9,
  options: [2, 5, 8, 10, 12, 14, 20, 24],
  capacity: 30,
  edited: false,
  ...patch,
});

/** Seconds of the steps, each with its preparation (10 s). */
const total = (moves: { seconds: number }[]) => guidedSeconds(moves);

describe('warmCoolSeconds', () => {
  it('is 3 + 3 minutes up to 30 and 5 + 5 above', () => {
    expect(warmCoolSeconds(20)).toEqual({ warmUp: 180, coolDown: 180 });
    expect(warmCoolSeconds(30)).toEqual({ warmUp: 180, coolDown: 180 });
    expect(warmCoolSeconds(31)).toEqual({ warmUp: 300, coolDown: 300 });
    expect(warmCoolSeconds(60)).toEqual({ warmUp: 300, coolDown: 300 });
  });
});

describe('buildWarmUp', () => {
  const full = session([
    item('Bodyweight_Squat', 3),
    item('Pushups', 3),
    item('Pullups', 3),
    item('Plank', 3, { type: 'timed', seconds: 40, capacity: 40, edited: false }),
  ]);

  it('maps the patterns to moves in slot order', () => {
    const { moves } = buildWarmUp(full, catalog, 45);
    expect([...new Set(moves.map((m) => m.stretchId))].slice(0, 4)).toEqual([
      'Standing_Hip_Circles',
      'Dynamic_Chest_Stretch',
      'Dynamic_Back_Stretch',
      'Cat_Stretch',
    ]);
  });

  it('never repeats a move and never exceeds the time', () => {
    for (const minutes of [20, 30, 31, 45, 60]) {
      const { moves, lightSet } = buildWarmUp(full, catalog, minutes);
      const ids = moves.map((m) => `${m.stretchId}/${m.side}`);
      expect(new Set(ids).size).toBe(ids.length);
      expect(total(moves) + (lightSet ? 45 : 0)).toBeLessThanOrEqual(
        warmCoolSeconds(minutes).warmUp,
      );
      for (const m of moves) {
        expect(m.seconds).toBeGreaterThanOrEqual(30);
        expect(m.seconds).toBeLessThanOrEqual(40);
      }
    }
  });

  it('lengthens the moves, then adds general ones, when the patterns are few', () => {
    const one = session([item('Pushups', 3)]);
    const { moves } = buildWarmUp(one, catalog, 45); // 300 - 45 = 255 s
    expect(moves[0]).toEqual({ stretchId: 'Dynamic_Chest_Stretch', seconds: 35, reverse: false });
    expect(moves[1]?.stretchId).toBe('Front_Leg_Raises'); // empty targets first
    expect(moves.length).toBeGreaterThan(2);
    expect(total(moves)).toBeLessThanOrEqual(255);
  });

  it('keeps only the moves that fit a short warm-up', () => {
    const { moves } = buildWarmUp(full, catalog, 20); // 180 - 45 = 135 s
    // hip circles (two sides) 85 s + chest 45 s: the back move (45 s) no longer fits
    expect(moves.map((m) => [m.stretchId, m.side])).toEqual([
      ['Standing_Hip_Circles', 'left'],
      ['Standing_Hip_Circles', 'right'],
      ['Dynamic_Chest_Stretch', undefined],
    ]);
  });

  it('loses moves to the preparation of each: 4 instead of 7 in a long warm-up', () => {
    const one = session([item('Pushups', 3)]);
    // 300 - 45 = 255 s: the chest move (40 + 10) and general ones with 10 s each (7 without preparation)
    const { moves } = buildWarmUp(one, catalog, 45);
    expect(moves.length).toBeGreaterThanOrEqual(4);
    expect(total(moves)).toBeLessThanOrEqual(255);
  });

  it('has no light set for an empty session', () => {
    const { moves, lightSet } = buildWarmUp(session([]), catalog, 45);
    expect(lightSet).toBeNull();
    expect(moves.length).toBeGreaterThan(0);
  });

  describe('light set', () => {
    it('halves the reps, rounding up', () => {
      const s = session([item('Pushups', 3, reps(11))]);
      expect(buildWarmUp(s, catalog, 45).lightSet).toEqual({ exerciseId: 'Pushups', reps: 6 });
    });

    it('halves the seconds of a timed exercise', () => {
      const s = session([
        item('Plank', 3, { type: 'timed', seconds: 35, capacity: 35, edited: false }),
      ]);
      expect(buildWarmUp(s, catalog, 45).lightSet).toEqual({ exerciseId: 'Plank', seconds: 18 });
    });

    it('uses the first ramp-up set of a weighted exercise', () => {
      const s = session([
        item(
          'Barbell_Squat',
          3,
          weighted({
            warmup: [
              { weight: 10, reps: 8 },
              { weight: 14, reps: 5 },
            ],
          }),
        ),
      ]);
      expect(buildWarmUp(s, catalog, 45).lightSet).toEqual({
        exerciseId: 'Barbell_Squat',
        weight: 10,
        reps: 8,
      });
    });

    it('otherwise takes the lightest option of at least half the weight', () => {
      const s = session([item('Barbell_Squat', 3, weighted())]);
      expect(buildWarmUp(s, catalog, 45).lightSet).toEqual({
        exerciseId: 'Barbell_Squat',
        weight: 10,
        reps: 5,
      });
    });

    it('falls back to the first option when none reaches half the weight', () => {
      const s = session([item('Barbell_Squat', 3, weighted({ weight: 40, options: [2, 5, 8] }))]);
      expect(buildWarmUp(s, catalog, 45).lightSet?.weight).toBe(2);
    });
  });
});

describe('buildCoolDown', () => {
  it('orders by sets, ties by dataset order, and doubles unilateral stretches', () => {
    const s = session([
      item('Bodyweight_Squat', 4), // quads 4: unilateral stretch, 60 s
      item('Plank', 3), // abs 3
      item('Pushups', 3), // chest 3
      item('Pullups', 1), // lats 1: unilateral, 60 s
    ]);
    expect(buildCoolDown(s, catalog, 45).map((r) => [r.stretchId, r.side, r.seconds])).toEqual([
      ['On_Your_Side_Quad_Stretch', 'left', 30],
      ['On_Your_Side_Quad_Stretch', 'right', 30],
      ['Elbows_Back', undefined, 30],
      ['Overhead_Stretch', undefined, 30],
      ['One_Arm_Against_Wall', 'left', 30],
      ['One_Arm_Against_Wall', 'right', 30],
    ]);
  });

  it('stops before exceeding the time and does not pad', () => {
    const s = session([item('Bodyweight_Squat', 4), item('Pushups', 3), item('Pullups', 2)]);
    // 30 min: 180 s; quads 75 + chest 40 + lats 75 = 190 does not fit
    const withAbs = session([...s.items, item('Plank', 1)]);
    const cool = buildCoolDown(withAbs, catalog, 30);
    expect(total(cool)).toBeLessThanOrEqual(180);
    expect(cool.length).toBeGreaterThanOrEqual(3);
    // one more muscle would overflow: stop there
    const hamstring = catalog.list.find((e) => e.primary.includes('hamstrings'));
    if (!hamstring) throw new Error('no hamstring exercise');
    const more = session([...withAbs.items, item(hamstring.id, 1)]);
    expect(total(buildCoolDown(more, catalog, 30))).toBeLessThanOrEqual(180);
    // a short session is not padded
    expect(buildCoolDown(session([item('Pushups', 3)]), catalog, 60)).toHaveLength(1);
  });

  it('dedupes a stretch shared by two muscles', () => {
    const curl = catalog.byId.get('Hammer_Curls');
    expect(curl?.primary).toEqual(['biceps']);
    const s = session([item('Pushups', 3), item('Hammer_Curls', 3)]);
    expect(buildCoolDown(s, catalog, 45).map((r) => r.stretchId)).toEqual(['Elbows_Back']);
  });

  it('skips a muscle that has no stretch', () => {
    const s = session([item('Seated_Dumbbell_Palms-Up_Wrist_Curl', 5), item('Pushups', 2)]);
    expect(buildCoolDown(s, catalog, 45).map((r) => r.stretchId)).toEqual(['Elbows_Back']);
  });
});

describe('buildStretchOnly', () => {
  const moves = buildStretchOnly();

  it('lists every mobility move, then every stretch, in dataset order, left before right', () => {
    const expected = [
      ...STRETCHES.filter((s) => s.kind === 'mobility'),
      ...STRETCHES.filter((s) => s.kind === 'stretch'),
    ].map((s) => s.id);
    expect([...new Set(moves.map((m) => m.stretchId))]).toEqual(expected);
    for (const [i, m] of moves.entries()) {
      if (m.side === 'right')
        expect(moves[i - 1]).toMatchObject({ stretchId: m.stretchId, side: 'left' });
    }
  });

  it('gives 35 s to a move and 30 s to a stretch, per side (left, right) when unilateral', () => {
    for (const move of moves) {
      const stretch = STRETCHES.find((s) => s.id === move.stretchId)!;
      expect(move.side !== undefined).toBe(stretch.unilateral);
      expect(move.reverse).toBe(stretch.reverses);
      expect(move.seconds).toBe(stretch.kind === 'mobility' ? 35 : 30);
    }
  });

  it('takes about 25 minutes with the preparations', () => {
    const minutes = guidedSeconds(moves) / 60;
    expect(minutes).toBeGreaterThanOrEqual(20);
    expect(minutes).toBeLessThanOrEqual(28);
  });
});

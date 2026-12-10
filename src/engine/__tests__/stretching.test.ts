import { describe, expect, it } from 'vitest';

import { STRETCHES } from '@/data/stretches';

import { computeLoads } from '../loads';
import { buildPlan } from '../plan';
import {
  buildCoolDown,
  buildStretchOnly,
  buildWarmUp,
  coolDownSeconds,
  guidedSeconds,
  mergeSessions,
  warmCoolSeconds,
  warmUpSeconds,
} from '../stretching';
import type { LoadedItem, LoadedSession, Prescription } from '../types';
import { catalog, scenarios } from './helpers';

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
  it('is 5 + 5 minutes at least, whatever the length of the training', () => {
    for (const minutes of [20, 30, 31, 60, 120])
      expect(warmCoolSeconds(minutes)).toEqual({ warmUp: 300, coolDown: 300 });
  });
});

/** Warm-up seconds: moves with preparations and side pauses, plus the light set. */
const warmTotal = (s: LoadedSession) =>
  total(buildWarmUp(s, catalog, 45).moves) + (buildWarmUp(s, catalog, 45).lightSet ? 45 : 0);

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

  it('takes between 5 and 8 minutes, light set included, whatever the length of the training', () => {
    for (const s of [full, session([item('Pushups', 3)]), session([])])
      for (const minutes of [20, 30, 31, 45, 60]) {
        const seconds = warmTotal(s);
        expect(seconds).toBeGreaterThanOrEqual(300);
        expect(seconds).toBeLessThanOrEqual(480);
        expect(seconds).toBe(warmUpSeconds(s, catalog));
        expect(buildWarmUp(s, catalog, minutes).moves).toEqual(buildWarmUp(s, catalog, 45).moves);
      }
  });

  it('never repeats a move, and every move has the same time, between 20 and 40 s', () => {
    for (const s of [full, session([item('Pushups', 3)]), session([])]) {
      const { moves } = buildWarmUp(s, catalog, 45);
      const keys = moves.map((m) => `${m.stretchId}/${m.side}`);
      expect(new Set(keys).size).toBe(keys.length);
      expect(new Set(moves.map((m) => m.seconds)).size).toBe(1);
      for (const m of moves) {
        expect(m.seconds).toBeGreaterThanOrEqual(20);
        expect(m.seconds).toBeLessThanOrEqual(40);
      }
    }
  });

  it('puts left before right, one after the other, and flags the circles that reverse', () => {
    const { moves } = buildWarmUp(full, catalog, 45);
    for (const [i, m] of moves.entries()) {
      if (m.side === 'right')
        expect(moves[i - 1]).toMatchObject({ stretchId: m.stretchId, side: 'left' });
      expect(m.reverse).toBe(STRETCHES.find((s) => s.id === m.stretchId)?.reverses);
    }
  });

  it('lengthens the moves, then adds general ones, when the patterns are few', () => {
    const one = session([item('Pushups', 3)]);
    const { moves } = buildWarmUp(one, catalog, 45);
    expect(moves[0]).toMatchObject({ stretchId: 'Dynamic_Chest_Stretch', seconds: 40 });
    expect(moves.length).toBeGreaterThan(2);
    expect(warmTotal(one)).toBeGreaterThanOrEqual(300);
  });

  it('shortens the moves, down to 20 s, when there are many patterns', () => {
    const many = session(
      [
        'Bodyweight_Squat',
        'Pushups',
        'Pullups',
        'Butt_Lift_Bridge',
        'Standing_Dumbbell_Upright_Row',
        'Plank',
      ].map((id) => item(id, 3)),
    );
    const { moves } = buildWarmUp(many, catalog, 45);
    expect(warmTotal(many)).toBeLessThanOrEqual(480);
    expect(moves[0]?.seconds).toBeLessThanOrEqual(35);
  });

  it('has no light set for an empty session, and still a warm-up of general moves', () => {
    const { moves, lightSet } = buildWarmUp(session([]), catalog, 45);
    expect(lightSet).toBeNull();
    expect(moves.length).toBeGreaterThan(0);
    expect(total(moves)).toBeGreaterThanOrEqual(300);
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
  it('orders by sets, ties by dataset order, left then right', () => {
    const s = session([
      item('Bodyweight_Squat', 4), // quads 4: per side
      item('Plank', 3), // abs 3
      item('Pushups', 3), // chest 3
      item('Pullups', 1), // lats 1: per side
    ]);
    const steps = buildCoolDown(s, catalog, 45);
    expect(steps.slice(0, 6).map((r) => [r.stretchId, r.side])).toEqual([
      ['On_Your_Side_Quad_Stretch', 'left'],
      ['On_Your_Side_Quad_Stretch', 'right'],
      ['Elbows_Back', undefined],
      ['Overhead_Stretch', undefined],
      ['One_Arm_Against_Wall', 'left'],
      ['One_Arm_Against_Wall', 'right'],
    ]);
  });

  it('takes between 5 and 8 minutes, whatever the length of the training', () => {
    const heavy = session([
      item('Bodyweight_Squat', 4),
      item('Pushups', 3),
      item('Pullups', 2),
      item('Plank', 1),
    ]);
    for (const s of [heavy, session([item('Pushups', 3)]), session([])]) {
      for (const minutes of [20, 30, 45, 90]) {
        const steps = buildCoolDown(s, catalog, minutes);
        expect(guidedSeconds(steps)).toBeGreaterThanOrEqual(300);
        expect(guidedSeconds(steps)).toBeLessThanOrEqual(480);
        expect(guidedSeconds(steps)).toBe(coolDownSeconds(s, catalog));
      }
    }
  });

  it('never repeats a stretch, and every step has the same time, from 20 to 45 s', () => {
    const s = session([item('Pushups', 3), item('Bodyweight_Squat', 2)]);
    const steps = buildCoolDown(s, catalog, 45);
    const keys = steps.map((m) => `${m.stretchId}/${m.side}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(steps.map((m) => m.seconds)).size).toBe(1);
    expect(steps[0]?.seconds).toBeGreaterThanOrEqual(20);
    expect(steps[0]?.seconds).toBeLessThanOrEqual(45);
  });

  it('lengthens the holds, then adds more stretches in dataset order, when few muscles worked', () => {
    const steps = buildCoolDown(session([item('Pushups', 3)]), catalog, 45);
    expect(steps[0]).toMatchObject({ stretchId: 'Elbows_Back', seconds: 45 });
    expect(steps.length).toBeGreaterThan(1);
  });

  it('dedupes a stretch shared by two muscles', () => {
    const curl = catalog.byId.get('Hammer_Curls');
    expect(curl?.primary).toEqual(['biceps']);
    const s = session([item('Pushups', 3), item('Hammer_Curls', 3)]);
    const ids = buildCoolDown(s, catalog, 45).map((r) => `${r.stretchId}/${r.side}`);
    expect(ids.filter((id) => id === 'Elbows_Back/undefined')).toHaveLength(1);
  });

  it('skips a muscle that has no stretch', () => {
    const s = session([item('Seated_Dumbbell_Palms-Up_Wrist_Curl', 5), item('Pushups', 2)]);
    expect(buildCoolDown(s, catalog, 45)[0]?.stretchId).toBe('Elbows_Back');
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

describe('coverage of every session of every scenario', () => {
  const sessions = scenarios.flatMap(({ input }) =>
    computeLoads(buildPlan(input, catalog), input, catalog).sessions.map((s) => ({
      s,
      minutes: input.schedule.minutes,
    })),
  );
  const stretchOf = (id: string) => STRETCHES.find((x) => x.id === id);

  it('every worked muscle that has a stretch gets one, in 5 to 8 minutes', () => {
    expect(sessions.length).toBeGreaterThan(100);
    for (const { s, minutes } of sessions) {
      const steps = buildCoolDown(s, catalog, minutes);
      const covered = new Set(steps.flatMap((x) => stretchOf(x.stretchId)?.targets ?? []));
      const worked = new Set(s.items.flatMap((i) => catalog.byId.get(i.exerciseId)?.primary ?? []));
      for (const muscle of worked) {
        if (!STRETCHES.some((x) => x.kind === 'stretch' && x.targets.includes(muscle))) continue;
        expect(covered.has(muscle), `${s.id} ${s.template}: ${muscle}`).toBe(true);
      }
      expect(guidedSeconds(steps)).toBeGreaterThanOrEqual(300);
      expect(guidedSeconds(steps)).toBeLessThanOrEqual(480);
    }
  });

  it('every movement pattern of the session, the slot and the exercise, gets its mobility move, in 5 to 8 minutes', () => {
    for (const { s, minutes } of sessions) {
      const { moves, lightSet } = buildWarmUp(s, catalog, minutes);
      const covered = new Set(moves.flatMap((x) => stretchOf(x.stretchId)?.targets ?? []));
      const patterns = s.items.flatMap((i) => [
        i.pattern,
        ...(catalog.byId.get(i.exerciseId)?.patterns ?? []),
      ]);
      for (const pattern of patterns) {
        if (!STRETCHES.some((x) => x.kind === 'mobility' && x.targets.some((p) => p === pattern)))
          continue;
        expect(covered.has(pattern as never), `${s.id} ${s.template}: ${pattern}`).toBe(true);
      }
      const seconds = guidedSeconds(moves) + (lightSet ? 45 : 0);
      expect(seconds).toBeGreaterThanOrEqual(300);
      expect(seconds).toBeLessThanOrEqual(480);
    }
  });
});

describe('mergeSessions: a pair', () => {
  const mine = session([item('Pushups', 3)]);
  const theirs = session([item('Bodyweight_Squat', 5)]);
  const squat = catalog.byId.get('Bodyweight_Squat')!;
  const position = (ids: string[], id: string) => (ids.includes(id) ? ids.indexOf(id) : Infinity);

  it('the warm-up has the move of a pattern that only the partner trains', () => {
    const move = STRETCHES.find(
      (s) => s.kind === 'mobility' && s.targets.some((t) => t === squat.patterns[0]),
    )!;
    const alone = buildWarmUp(mine, catalog).moves.map((m) => m.stretchId);
    const together = buildWarmUp(mergeSessions(mine, theirs), catalog).moves.map(
      (m) => m.stretchId,
    );
    // Alone it can only come as a filler, after the moves of the session; together it is planned.
    expect(together).toContain(move.id);
    expect(position(together, move.id)).toBeLessThan(position(alone, move.id));
  });

  it('the cool-down has the stretch of a muscle that only the partner works', () => {
    const stretch = STRETCHES.find(
      (s) => s.kind === 'stretch' && s.targets.includes(squat.primary[0]!),
    )!;
    const alone = buildCoolDown(mine, catalog).map((m) => m.stretchId);
    const together = buildCoolDown(mergeSessions(mine, theirs), catalog).map((m) => m.stretchId);
    // The partner works it the most: first together, at best a filler alone.
    expect(position(together, stretch.id)).toBe(0);
    expect(position(alone, stretch.id)).toBeGreaterThan(0);
  });

  it('with one session it is that session', () => {
    expect(mergeSessions(mine)).toBe(mine);
  });
});

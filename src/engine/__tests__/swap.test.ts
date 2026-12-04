import { describe, expect, it } from 'vitest';

import { requireExercise } from '@/data';

import { buildPlan } from '../plan';
import { pickRandomSwap, slotAlternatives, swapPool } from '../swap';
import { catalog, makeInput } from './helpers';

describe('slotAlternatives', () => {
  it('lists doable, non-excluded exercises of the same pattern, current one included', () => {
    const input = makeInput({ excluded: { Dumbbell_Squat: true } });
    const ids = slotAlternatives({ pattern: 'squat' }, input, catalog).map((e) => e.id);
    expect(ids).toContain('Goblet_Squat');
    expect(ids).toContain('Bodyweight_Squat');
    expect(ids).not.toContain('Dumbbell_Squat'); // excluded
    expect(ids).not.toContain('Barbell_Squat'); // no barbell
  });
});

describe('slotAlternatives: with the session', () => {
  const input = makeInput();
  const knee = { pattern: 'push_horizontal' as const, exerciseId: 'Knee_Push-Up' };
  const bench = { pattern: 'push_horizontal' as const, exerciseId: 'Dumbbell_Bench_Press' };

  it('leaves out chains already in the session, but keeps the chain of the exercise being replaced', () => {
    const ids = slotAlternatives(bench, input, catalog, {}, { items: [knee, bench] }).map(
      (e) => e.id,
    );
    expect(ids).toContain('Dumbbell_Bench_Press');
    for (const id of ['Pushups', 'Incline_Push-Up', 'Wall_Push-Up', 'Push-Ups_With_Feet_Elevated'])
      expect(ids).not.toContain(id);
    // The exercise in the slot keeps its own chain: its siblings stay on offer.
    const own = slotAlternatives(knee, input, catalog, {}, { items: [knee, bench] }).map(
      (e) => e.id,
    );
    expect(own).toContain('Pushups');
    expect(own).toContain('Knee_Push-Up');
  });

  it('is unchanged without a session', () => {
    const ids = slotAlternatives(bench, input, catalog).map((e) => e.id);
    expect(ids).toContain('Pushups');
  });
});

describe('swapPool', () => {
  const input = makeInput();
  const session = buildPlan(input, catalog).sessions[0]!;

  it('leaves out exercises that are already in the session', () => {
    for (const item of session.items) {
      const pool = swapPool(session, item, input, catalog).map((e) => e.id);
      for (const other of session.items) expect(pool).not.toContain(other.exerciseId);
    }
  });

  it('leaves out variants of a progression chain that another exercise of the session is in', () => {
    const knee = { pattern: 'push_horizontal' as const, exerciseId: 'Knee_Push-Up' };
    const bench = { pattern: 'push_horizontal' as const, exerciseId: 'Dumbbell_Bench_Press' };
    const pool = swapPool({ items: [knee, bench] }, bench, input, catalog).map((e) => e.id);
    expect(pool.length).toBeGreaterThan(0);
    for (const id of ['Pushups', 'Incline_Push-Up', 'Wall_Push-Up', 'Push-Ups_With_Feet_Elevated'])
      expect(pool).not.toContain(id);
    // Replacing the push-up itself may offer its own chain.
    const own = swapPool({ items: [knee, bench] }, knee, input, catalog).map((e) => e.id);
    expect(own).toContain('Pushups');
  });

  it('prefers exercises that train the same primary muscles', () => {
    const row = session.items.find((i) => i.pattern === 'pull_horizontal')!;
    const current = requireExercise(row.exerciseId);
    const pool = swapPool(session, row, input, catalog);
    expect(pool.length).toBeGreaterThan(0);
    for (const option of pool) {
      expect(option.primary.some((m) => current.primary.includes(m))).toBe(true);
    }
  });

  it('falls back to the whole pattern when no option shares a primary muscle', () => {
    // A squat sitting in the calves slot: no calf exercise trains the quads.
    const item = { pattern: 'calves' as const, exerciseId: 'Goblet_Squat' };
    const pool = swapPool({ items: [] }, item, input, catalog);
    expect(pool.length).toBeGreaterThan(0);
    expect(pool.every((e) => e.patterns.includes('calves'))).toBe(true);
    expect(pool.some((e) => e.primary.includes('quads'))).toBe(false);
  });

  it('is empty when nothing else fits', () => {
    const [only, ...others] = slotAlternatives({ pattern: 'core' }, input, catalog);
    const excluded = Object.fromEntries(others.map((e) => [e.id, true as const]));
    const item = { pattern: 'core' as const, exerciseId: only!.id };
    expect(swapPool({ items: [item] }, item, { ...input, excluded }, catalog)).toEqual([]);
  });
});

describe('pickRandomSwap', () => {
  const pool = ['Pushups', 'Push-Up_Wide', 'Incline_Push-Up'].map(requireExercise);

  it('maps the random number onto the pool', () => {
    expect(pickRandomSwap(pool, () => 0)?.id).toBe('Pushups');
    expect(pickRandomSwap(pool, () => 0.5)?.id).toBe('Push-Up_Wide');
    expect(pickRandomSwap(pool, () => 0.999)?.id).toBe('Incline_Push-Up');
    expect(pickRandomSwap(pool, () => 1)?.id).toBe('Incline_Push-Up');
  });

  it('avoids the exercise the user just swapped away from', () => {
    expect(pickRandomSwap(pool, () => 0, 'Pushups')?.id).toBe('Push-Up_Wide');
  });

  it('still offers the avoided exercise when it is the only one', () => {
    expect(pickRandomSwap(pool.slice(0, 1), () => 0, 'Pushups')?.id).toBe('Pushups');
  });

  it('returns nothing for an empty pool', () => {
    expect(pickRandomSwap([], () => 0)).toBeUndefined();
  });
});

describe('slotAlternatives: who is asking', () => {
  const input = makeInput({ equipment: { db: true, bench: true, bar: true } });
  it('offers no weighted exercise under 14, nor intermediate ones at level 1', () => {
    const adult = slotAlternatives({ pattern: 'push_horizontal' }, input, catalog);
    expect(adult.some((e) => e.type === 'weighted')).toBe(true);
    const minor = slotAlternatives({ pattern: 'push_horizontal' }, input, catalog, {
      level: 1,
      minor: true,
    });
    expect(minor.length).toBeGreaterThan(0);
    expect(minor.every((e) => e.type !== 'weighted' && e.level === 'beginner')).toBe(true);
  });

  it('swapPool follows the same rules', () => {
    const session = buildPlan(input, catalog).sessions[0]!;
    const item = session.items.find((i) => i.pattern === 'squat')!;
    const pool = swapPool(session, item, input, catalog, { level: 1, minor: true });
    expect(pool.every((e) => e.type !== 'weighted')).toBe(true);
  });
});

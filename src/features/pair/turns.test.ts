import { describe, expect, it } from 'vitest';

import type { LoadedItem, LoadedSession } from '@/engine';

import { mateSlot, pairSlots, type Slot, turnsOf } from './turns';

const item = (id: string, sets: number): LoadedItem => ({ exerciseId: id, sets }) as LoadedItem;

const order = (slots: Slot[]) =>
  turnsOf(slots).map((t) => `${t.person === 'me' ? 'm' : 'p'}${t.slot}.${t.set}`);

describe('turnsOf: alternating sets', () => {
  const pair: Slot[] = [
    { key: 'a', group: 'a', items: { me: item('x', 2), p2: item('y', 2) } },
    { key: 'b', group: 'a', items: { me: item('z', 2), p2: item('w', 2) } },
  ];

  it('goes A1 me, A1 partner, A2 me, A2 partner, then back to A1 me', () => {
    expect(order(pair)).toEqual(['m0.0', 'p0.0', 'm1.0', 'p1.0', 'm0.1', 'p0.1', 'm1.1', 'p1.1']);
  });

  it('finds the mate of each slot of a pair', () => {
    expect([mateSlot(pair, 0), mateSlot(pair, 1)]).toEqual([1, 0]);
  });

  it('lets the one with more sets go on in alternation alone', () => {
    const slots: Slot[] = [
      { key: 'a', group: 'a', items: { me: item('x', 3), p2: item('y', 1) } },
      { key: 'b', group: 'a', items: { me: item('z', 2), p2: item('w', 1) } },
    ];
    expect(order(slots)).toEqual(['m0.0', 'p0.0', 'm1.0', 'p1.0', 'm0.1', 'm1.1', 'm0.2']);
  });

  it('a slot only one person has is done by them, still in turns with its mate', () => {
    const slots: Slot[] = [
      { key: 'a', group: 'a', items: { me: item('x', 1), p2: item('y', 1) } },
      { key: 'b', group: 'a', items: { me: item('z', 1) } },
    ];
    expect(order(slots)).toEqual(['m0.0', 'p0.0', 'm1.0']);
  });

  it('keeps the exercises in a row when there is no group', () => {
    const slots: Slot[] = [
      { key: 'a', items: { me: item('x', 2), p2: item('y', 1) } },
      { key: 'b', items: { me: item('z', 1) } },
    ];
    expect(order(slots)).toEqual(['m0.0', 'p0.0', 'm0.1', 'm1.0']);
    expect(mateSlot(slots, 0)).toBeUndefined();
  });
});

describe('the owner pairing is checked again for each person', () => {
  const session = (items: [string, string, string?][]): LoadedSession =>
    ({
      items: items.map(([key, exerciseId, group]) => ({
        key,
        exerciseId,
        sets: 2,
        ...(group && { group }),
      })),
    }) as LoadedSession;
  const owner = session([
    ['a', 'Dumbbell_Bench_Press', 'a'],
    ['b', 'One-Arm_Dumbbell_Row', 'a'],
  ]);
  const hyper = { me: 'hypertrophy', p2: 'hypertrophy' } as const;

  it('keeps the pair for everyone when the rules hold for both', () => {
    const slots = pairSlots(owner, owner, hyper);
    expect(slots.every((slot) => !slot.straight)).toBe(true);
    expect(mateSlot(slots, 0, 'p2')).toBe(1);
  });

  it('a partner with the goal strength does the heavy compounds in a row, the owner alternates', () => {
    const slots = pairSlots(owner, owner, { me: 'hypertrophy', p2: 'strength' });
    expect(slots[0]?.straight).toEqual({ p2: true });
    expect(mateSlot(slots, 0, 'me')).toBe(1);
    expect(mateSlot(slots, 0, 'p2')).toBeUndefined();
    expect(order(slots)).toEqual(['m0.0', 'p0.0', 'm1.0', 'p0.1', 'm0.1', 'p1.0', 'm1.1', 'p1.1']);
  });

  it('a partner variant sharing muscles does their sets in a row', () => {
    const partner = session([
      ['a', 'Dumbbell_Bench_Press'],
      ['b', 'Pushups'],
    ]);
    const slots = pairSlots(owner, partner, hyper);
    expect(slots[0]?.straight).toEqual({ p2: true });
    expect(slots[1]?.straight).toEqual({ p2: true });
  });

  it('a partner who lacks one of the two exercises does the other in a row', () => {
    const slots = pairSlots(owner, session([['a', 'Dumbbell_Bench_Press']]), hyper);
    expect(mateSlot(slots, 0, 'p2')).toBeUndefined();
    expect(mateSlot(slots, 0, 'me')).toBe(1);
  });
});

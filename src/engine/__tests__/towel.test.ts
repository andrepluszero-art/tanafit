import { describe, expect, it } from 'vitest';

import { computeLoads } from '../loads';
import { buildPlan } from '../plan';
import type { CustomDay } from '../types';
import { catalog, levelsOf, makeInput } from './helpers';

const noTowel = { db: true, bench: true, bands: true, box: true, bar: true } as const;

const idsOf = (plan: ReturnType<typeof buildPlan>) =>
  plan.sessions.flatMap((s) => s.items.map((i) => i.exerciseId));

describe('the towel', () => {
  it('without a towel the towel row is never proposed, even to a beginner', () => {
    const input = makeInput({
      equipment: noTowel,
      profile: { ...makeInput().profile, levels: levelsOf('beginner') },
    });
    expect(idsOf(buildPlan(input, catalog))).not.toContain('Towel_Row');
  });

  it('with a towel the beginner gets the towel row', () => {
    const input = makeInput({
      equipment: { ...noTowel, towel: true },
      profile: { ...makeInput().profile, levels: { ...levelsOf('beginner'), pull: 0 } },
    });
    expect(idsOf(buildPlan(input, catalog))).toContain('Towel_Row');
  });

  it('a saved custom day with the towel row and no towel: replaced or removed, with a notice', () => {
    const day: CustomDay = {
      weekday: 0,
      name: 'Pull',
      items: [{ exerciseId: 'Towel_Row', sets: 3, repsMin: 8, repsMax: 12, rest: 60 }],
    };
    const input = makeInput({
      equipment: noTowel,
      planMode: 'custom',
      customPlan: [day],
    });
    const loaded = computeLoads(buildPlan(input, catalog), input, catalog);
    const session = loaded.sessions[0]!;
    expect(session.items.map((i) => i.exerciseId)).not.toContain('Towel_Row');
    const notice = session.notices?.find((n) => n.exerciseId === 'Towel_Row');
    expect(notice).toBeDefined();
    if (notice?.kind === 'noEquipment') {
      expect(session.items.map((i) => i.exerciseId)).toContain(notice.replacedBy);
    } else {
      expect(notice?.kind).toBe('noEquipmentDropped');
    }
  });

  it('the same custom day keeps the towel row for who has a towel', () => {
    const day: CustomDay = {
      weekday: 0,
      name: 'Pull',
      items: [{ exerciseId: 'Towel_Row', sets: 3, repsMin: 8, repsMax: 12, rest: 60 }],
    };
    const input = makeInput({
      equipment: { ...noTowel, towel: true },
      planMode: 'custom',
      customPlan: [day],
    });
    const session = computeLoads(buildPlan(input, catalog), input, catalog).sessions[0]!;
    expect(session.items.map((i) => i.exerciseId)).toEqual(['Towel_Row']);
    expect(session.notices).toBeUndefined();
  });

  it('a saved swap to the towel row with no towel: the slot gets another exercise, with a notice', () => {
    const withTowel = makeInput({ equipment: { ...noTowel, towel: true } });
    const slot = buildPlan(withTowel, catalog).sessions[0]!.items.find(
      (i) => i.pattern === 'pull_horizontal',
    )!;
    const input = makeInput({ equipment: noTowel, swaps: { [slot.key]: 'Towel_Row' } });
    const session = computeLoads(buildPlan(input, catalog), input, catalog).sessions[0]!;
    const filled = session.items.find((i) => i.key === slot.key);
    expect(filled?.exerciseId).not.toBe('Towel_Row');
    expect(session.notices).toContainEqual({
      kind: 'noEquipment',
      exerciseId: 'Towel_Row',
      replacedBy: filled?.exerciseId,
    });
  });

  it('with the towel the saved swap holds and there is no notice', () => {
    const withTowel = makeInput({ equipment: { ...noTowel, towel: true } });
    const slot = buildPlan(withTowel, catalog).sessions[0]!.items.find(
      (i) => i.pattern === 'pull_horizontal',
    )!;
    const input = makeInput({
      equipment: { ...noTowel, towel: true },
      swaps: { [slot.key]: 'Towel_Row' },
    });
    const session = computeLoads(buildPlan(input, catalog), input, catalog).sessions[0]!;
    expect(session.items.find((i) => i.key === slot.key)?.exerciseId).toBe('Towel_Row');
    expect(session.notices).toBeUndefined();
  });
});

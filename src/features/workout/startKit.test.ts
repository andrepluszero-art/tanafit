import { describe, expect, it } from 'vitest';

import { buildPlan, computeLoads, coolDownSeconds, mergeSessions, warmUpSeconds } from '@/engine';
import { catalog, makeInput } from '@/engine/__tests__/helpers';

import { startKit } from './startKit';

const input = makeInput();
const mine = computeLoads(buildPlan(input, catalog), input, catalog).sessions[0]!;
const theirs = {
  ...mine,
  items: mine.items.map((i) => ({ ...i, exerciseId: 'Bodyweight_Squat', sets: 6 })),
};

describe('startKit: a pair', () => {
  it('the time of warm-up and cool-down is that of the lists done for both sessions', () => {
    const together = mergeSessions(mine, theirs);
    const kit = startKit([mine, theirs], catalog, input.equipment);
    expect(kit.warmCoolSeconds).toBe(
      warmUpSeconds(together, catalog) + coolDownSeconds(together, catalog),
    );
  });
});

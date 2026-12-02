import type { IsoDate } from '@/engine';
import { createSampleSnapshot } from '@/store/defaults';
import type { Snapshot } from '@/store/types';

/**
 * The sample profile as an intermediate man (all zones at level 2, age 30: a plan needs the age). The numbers in older
 * tests were written for it; the real sample starts at level 0 and is covered by the plan tests.
 */
export function createIntermediateSnapshot(today: IsoDate): Snapshot {
  const snapshot = createSampleSnapshot(today);
  const levels = { push: 2, pull: 2, legs: 2, posterior: 2, core: 2 } as const;
  return {
    ...snapshot,
    state: { ...snapshot.state, profile: { ...snapshot.state.profile, levels, age: 30 } },
  };
}

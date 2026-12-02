import { addDays, mondayOnOrAfter } from './dates';
import type { Catalog, EngineInput, IsoDate, LoadedPlan } from './types';

export type NextBlock = {
  /** Capacities to start the next block from, by exercise id. */
  carried: Partial<Record<string, number>>;
  /** First day of the next block: the Monday after the plan ends (or after today). */
  start: IsoDate;
};

/**
 * Prepares the next training block. Every exercise of the current plan keeps
 * the capacity it has now: there is no automatic growth, so the new plan
 * continues from what was really done. Calculated loads keep the global load
 * scale baked in, because the scale itself is reset to 100 % for the new block.
 */
export function nextBlock(
  loaded: LoadedPlan,
  input: Pick<EngineInput, 'profile' | 'schedule' | 'loadScale' | 'carried'>,
  catalog: Catalog,
  today: IsoDate,
): NextBlock {
  const carried: Partial<Record<string, number>> = { ...input.carried };

  for (const [id, capacity] of Object.entries(loaded.capacity)) {
    const exercise = catalog.byId.get(id);
    if (!exercise) continue;
    const scale =
      exercise.type === 'weighted' && capacity.source !== 'edit' ? input.loadScale || 1 : 1;
    carried[id] = capacity.value * scale;
  }

  const lastDate = loaded.sessions.at(-1)?.date ?? today;
  const after = lastDate > today ? lastDate : today;
  return { carried, start: mondayOnOrAfter(addDays(after, 1)) };
}

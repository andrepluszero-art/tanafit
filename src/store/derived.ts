import type { MuscleId } from '@/data';
import { buildPlan, computeLoads, type LoadedPlan, toIsoDate, weeklyVolume } from '@/engine';

import { CATALOG } from './catalog';
import type { AppState } from './schema';
import { useAppStore } from './store';

export type DerivedPlan = {
  /** The whole plan with a prescription for every exercise. */
  plan: LoadedPlan;
  /** Planned sets per muscle in a regular week. */
  volume: Partial<Record<MuscleId, number>>;
};

let cachedFor: AppState | undefined;
let cachedToday: string | undefined;
let cached: DerivedPlan | undefined;

/**
 * Computes the plan for a state. The plan is never stored: it is derived from
 * the state on demand and cached for as long as the state object is the same.
 */
export function derivePlan(state: AppState): DerivedPlan {
  // Today matters for sessions that were missed; the cache also depends on it.
  const today = toIsoDate(new Date());
  if (cached && cachedFor === state && cachedToday === today) return cached;
  const plan = computeLoads(buildPlan(state, CATALOG), { ...state, today }, CATALOG);
  cached = { plan, volume: weeklyVolume(plan, CATALOG) };
  cachedFor = state;
  cachedToday = today;
  return cached;
}

/** The current plan, recomputed whenever the state changes. */
export function usePlan(): DerivedPlan {
  return derivePlan(useAppStore((store) => store.state));
}

import type { MuscleId } from '@/data';
import {
  buildPairPlan,
  buildPlan,
  computeLoads,
  type LoadedPlan,
  pairInput,
  toIsoDate,
  weeklyVolume,
} from '@/engine';

import { CATALOG } from './catalog';
import type { AppState } from './schema';
import { type Person, useAppStore } from './store';

export type DerivedPlan = {
  /** The whole plan with a prescription for every exercise. */
  plan: LoadedPlan;
  /** Planned sets per muscle in a regular week. */
  volume: Partial<Record<MuscleId, number>>;
};

type Cache = {
  state?: AppState;
  /** The owner's state the partner's plan was built on (the calendar and kit come from it). */
  host?: AppState;
  today?: string;
  value?: DerivedPlan;
};

/** One cache per person, so showing both never evicts the other. */
const caches: Record<Person, Cache> = { me: {}, p2: {} };

/**
 * Computes the plan for a state. The plan is never stored: it is derived from
 * the state on demand and cached for as long as the state object is the same.
 *
 * The owner (`personId` `me`) gets their own plan. Any other person is the partner: their plan is
 * the owner's shared sessions with their own variants and loads (`buildPairPlan`), built on the
 * owner's state currently in the store.
 */
export function derivePlan(state: AppState): DerivedPlan {
  // Today matters for sessions that were missed; the cache also depends on it.
  const today = toIsoDate(new Date());
  const person: Person = state.personId === 'me' ? 'me' : 'p2';
  const host = person === 'me' ? undefined : useAppStore.getState().state;
  const cache = caches[person];
  if (cache.value && cache.state === state && cache.host === host && cache.today === today) {
    return cache.value;
  }
  const plan = host
    ? buildPairPlan(host, state, host.partner?.pairDays ?? [], CATALOG, today)
    : computeLoads(buildPlan(state, CATALOG), { ...state, today }, CATALOG);
  const value = { plan, volume: weeklyVolume(plan, CATALOG) };
  caches[person] = { state, host, today, value };
  return value;
}

/**
 * A person's state as the engine sees it. The partner trains on the owner's kit and calendar: the
 * equipment, its configuration, the schedule, the plan mode and focus come from the owner, as in
 * their plan (`pairInput`). Use it wherever the partner's state feeds the engine outside of
 * `derivePlan` (level-ups, level changes); the owner's state is returned as it is.
 */
export function engineState(state: AppState): AppState & { zoneFallback?: boolean } {
  if (state.personId === 'me') return state;
  const shared = pairInput(useAppStore.getState().state, state);
  return {
    ...state,
    schedule: shared.schedule,
    equipment: shared.equipment,
    equipmentConfig: shared.equipmentConfig,
    shifts: shared.shifts,
    planMode: shared.planMode,
    customPlan: shared.customPlan,
    focus: shared.focus,
    zoneFallback: shared.zoneFallback,
  };
}

/** The current plan of the owner, recomputed whenever the state changes. */
export function usePlan(): DerivedPlan {
  return derivePlan(useAppStore((store) => store.state));
}

/**
 * The current plan of a person. Without a partner, `p2` gives the owner's plan.
 * The partner's plan also follows the owner's state (calendar, kit, shared days).
 */
export function usePlanFor(person: Person): DerivedPlan {
  const own = useAppStore((store) => (person === 'me' ? store.state : store.partner?.state));
  const host = useAppStore((store) => store.state);
  return derivePlan(own ?? host);
}

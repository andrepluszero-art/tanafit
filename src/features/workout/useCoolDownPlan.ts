import { useMemo } from 'react';

import { buildCoolDown, type LoadedSession, warmCoolSeconds } from '@/engine';
import { CATALOG, useAppStore } from '@/store';

/** The planned cool-down of a session: its steps and its length in minutes. */
export function useCoolDownPlan(session: LoadedSession) {
  const budget = useAppStore((store) => store.state.schedule.minutes);
  const steps = useMemo(() => buildCoolDown(session, CATALOG, budget), [session, budget]);
  const minutes = Math.round(warmCoolSeconds(budget).coolDown / 60);
  return { steps, minutes };
}

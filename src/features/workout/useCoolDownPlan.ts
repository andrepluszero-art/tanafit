import { useMemo } from 'react';

import { buildCoolDown, guidedSeconds, type LoadedSession } from '@/engine';
import { CATALOG, useAppStore } from '@/store';

/** The planned cool-down of a session: its steps and its length in minutes. */
export function useCoolDownPlan(session: LoadedSession) {
  const budget = useAppStore((store) => store.state.schedule.minutes);
  const steps = useMemo(() => buildCoolDown(session, CATALOG, budget), [session, budget]);
  const minutes = Math.ceil(guidedSeconds(steps) / 60);
  return { steps, minutes };
}

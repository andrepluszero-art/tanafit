import { useMemo } from 'react';

import { buildCoolDown, guidedSeconds, type LoadedSession, mergeSessions } from '@/engine';
import { CATALOG, useAppStore } from '@/store';

/**
 * The planned cool-down of a session: its steps and its length in minutes. In a pair (with the
 * partner's session) the stretches cover the muscles of both.
 */
export function useCoolDownPlan(session: LoadedSession, partnerSession?: LoadedSession) {
  const budget = useAppStore((store) => store.state.schedule.minutes);
  const steps = useMemo(
    () =>
      buildCoolDown(
        partnerSession ? mergeSessions(session, partnerSession) : session,
        CATALOG,
        budget,
      ),
    [session, partnerSession, budget],
  );
  const minutes = Math.ceil(guidedSeconds(steps) / 60);
  return { steps, minutes };
}

import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { LoadedSession } from '@/engine';
import { actions } from '@/store';

import { GuidedSteps } from './GuidedSteps';
import { useCoolDownPlan } from './useCoolDownPlan';

/** The time spent is cut at this many times the planned cool-down. stima (spec v2 §7.2) */
const MAX_FACTOR = 2;

/**
 * The guided cool-down of a saved workout. When it is completed (not when skipped) the minutes
 * spent are added to the saved workout, once.
 */
export function CoolDown({
  session,
  onDone,
  onSkip,
}: {
  session: LoadedSession;
  onDone: () => void;
  onSkip: () => void;
}) {
  const { t } = useTranslation();
  const { steps, minutes } = useCoolDownPlan(session);
  const [startedAt] = useState(() => Date.now());
  const done = useCallback(() => {
    actions.addCoolDown(session.id, (Date.now() - startedAt) / 60_000, minutes * MAX_FACTOR);
    onDone();
  }, [session.id, minutes, startedAt, onDone]);
  return (
    <GuidedSteps
      steps={steps}
      onDone={done}
      onSkip={onSkip}
      skipLabel={t('workout.cooldown.skip')}
    />
  );
}

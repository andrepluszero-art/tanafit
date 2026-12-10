import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { LoadedSession } from '@/engine';
import { actionsFor, type Person } from '@/store';

import { GuidedSteps } from './GuidedSteps';
import { useCoolDownPlan } from './useCoolDownPlan';

/** The time spent is cut at this many times the planned cool-down. stima (spec v2 §7.2) */
const MAX_FACTOR = 2;
const ME: readonly Person[] = ['me'];

/**
 * The guided cool-down of a saved workout. When it is completed (not when skipped) the minutes
 * spent are added to the saved workout, once.
 */
export function CoolDown({
  session,
  partnerSession,
  onDone,
  onSkip,
  people = ME,
}: {
  session: LoadedSession;
  /** The partner's session in a pair workout: the stretches cover both people. */
  partnerSession?: LoadedSession;
  onDone: () => void;
  onSkip: () => void;
  /** Whose workouts get the minutes: the owner by default, both people in a pair workout. */
  people?: readonly Person[];
}) {
  const { t } = useTranslation();
  const { steps, minutes } = useCoolDownPlan(session, partnerSession);
  const [startedAt] = useState(() => Date.now());
  const done = useCallback(() => {
    for (const person of people) {
      actionsFor(person).addCoolDown(
        session.id,
        (Date.now() - startedAt) / 60_000,
        minutes * MAX_FACTOR,
      );
    }
    onDone();
  }, [session.id, minutes, startedAt, onDone, people]);
  return (
    <GuidedSteps
      steps={steps}
      onDone={done}
      onSkip={onSkip}
      skipLabel={t('workout.cooldown.skip')}
      endLine={t(people.length > 1 ? 'workout.cooldown.finishedPair' : 'workout.cooldown.finished')}
    />
  );
}

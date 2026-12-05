import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import type { LoadedSession } from '@/engine';
import { useSessionLabels } from '@/features/plan/useSessionLabels';
import { clampMinutes } from '@/features/workout/shared';
import styles from '@/features/workout/Workout.module.css';
import { navigate } from '@/lib/router';
import { actionsFor } from '@/store';

import type { PairFinish } from './PairWorkoutScreen';
import { PEOPLE } from './turns';

type Props = PairFinish & { session: LoadedSession; partnerSession: LoadedSession };

/** End of a pair workout: saves it for both people, with the same duration. */
export function PairFinishView({ session, startedAt, minutes }: Props) {
  const { t } = useTranslation();
  const labels = useSessionLabels();
  // One duration for both, fixed on arrival.
  const [total] = useState(() => minutes ?? clampMinutes(startedAt, session.minutes));

  // Saved once, on arrival: finishing does nothing for a person with no workout running.
  useEffect(() => {
    for (const person of PEOPLE) {
      actionsFor(person).finishWorkout({
        now: Date.now(),
        rpe: null,
        minutes: total,
        label: labels.name(session),
      });
    }
  }, [total, session, labels]);

  return (
    <div className={styles.screen}>
      <h1 className={styles.name}>{t('pair.end.title', { minutes: total })}</h1>
      <div className={styles.grow} />
      <Button onClick={() => navigate({ name: 'plan' })}>{t('workout.end.close')}</Button>
    </div>
  );
}

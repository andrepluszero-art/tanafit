import { useTranslation } from 'react-i18next';

import { clock, useElapsed } from '@/lib/useElapsed';

import styles from './Stopwatch.module.css';

/** The time since a workout started, always computed from the saved start. */
export function Stopwatch({ startedAt }: { startedAt: number }) {
  const { t } = useTranslation();
  return (
    <p className={styles.clock} role="timer" aria-label={t('workout.elapsed')}>
      {clock(useElapsed(startedAt))}
    </p>
  );
}

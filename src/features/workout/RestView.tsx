import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { formatClock } from '@/i18n/format';

import styles from './Workout.module.css';

type Props = {
  /** Seconds left. */
  remaining: number;
  /** "Ok, prossima serie 8 invece di 10", when the next set was lowered. */
  notice: string | null;
  after: string;
  onAdjust: (seconds: number) => void;
  onSkip: () => void;
  onFix: () => void;
};

/** The automatic rest between sets: big clock, what comes next, and a way to correct the last set. */
export function RestView({ remaining, notice, after, onAdjust, onSkip, onFix }: Props) {
  const { t } = useTranslation();
  return (
    <div className={styles.rest} role="timer" aria-label={t('session.timer.label')}>
      <p className={styles.setLabel}>{t('workout.run.rest')}</p>
      <output className={styles.value} aria-live="off">
        {formatClock(Math.max(0, remaining))}
      </output>
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      <p className={styles.secondary}>{after}</p>
      <div className={styles.adjust}>
        <Button aria-label={t('session.timer.minusLabel')} onClick={() => onAdjust(-15)}>
          {t('session.timer.minus')}
        </Button>
        <Button aria-label={t('session.timer.plusLabel')} onClick={() => onAdjust(15)}>
          {t('session.timer.plus')}
        </Button>
      </div>
      <Button variant="primary" className={styles.main} onClick={onSkip}>
        {t('session.timer.skip')}
      </Button>
      <Button variant="ghost" onClick={onFix}>
        {t('workout.run.fixLast')}
      </Button>
    </div>
  );
}

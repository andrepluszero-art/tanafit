import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { formatClock } from '@/i18n/format';

import type { Say } from './useVoice';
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
  /** Speaks the rest; does nothing when the voice is off. */
  say?: Say;
  /** A short encouragement said before the rest announcement. */
  cheer?: string | null;
  /** Alternating sets: what comes next, said after the rest announcement. */
  spokenNext?: string;
  /** The photos of what comes next, to get ready during the rest. */
  photo?: ReactNode;
};

/** The automatic rest between sets: big clock, what comes next, and a way to correct the last set. */
export function RestView({
  remaining,
  notice,
  after,
  onAdjust,
  onSkip,
  onFix,
  say,
  cheer,
  spokenNext,
  photo,
}: Props) {
  const { t } = useTranslation();
  const first = useRef(remaining);
  const opening = useRef([cheer, t('workout.speak.rest', { count: remaining }), spokenNext]);

  // "Recupero 90 secondi" once, then "10 secondi" and "3, 2, 1"; no encouragement near the end.
  useEffect(() => say?.(opening.current.filter(Boolean).join('. '), { queue: true }), [say]);
  useEffect(() => {
    if (remaining >= first.current) return;
    if (remaining === 10) say?.(t('workout.speak.tenSeconds'), { queue: true });
    else if (remaining >= 1 && remaining <= 3) say?.(String(remaining), { queue: true });
  }, [remaining, say, t]);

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
      {photo}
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

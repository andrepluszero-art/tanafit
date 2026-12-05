import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { beep } from '@/lib/beep';
import { useCountdown } from '@/lib/useCountdown';
import { vibrate } from '@/lib/vibrate';

import styles from './LeadIn.module.css';
import type { Say } from './useVoice';

/** Seconds of the countdown before a timed set: "3, 2, 1, go". */
export const LEAD_IN_SECONDS = 3;

type Props = {
  /** Called once, when the countdown reaches zero ("Go"). */
  onDone: () => void;
  /** Called when the user cancels; the countdown stops and nothing starts. */
  onCancel: () => void;
  /** Speaks "3, 2, 1, go"; does nothing when the voice is off. The numbers are always on screen. */
  say?: Say;
};

/**
 * The "3, 2, 1, go" before every timed set: big numbers over the whole screen, a beep and the voice
 * (if on) at every number. Each number is announced once, whatever the re-renders.
 */
export function LeadIn({ onDone, onCancel, say }: Props) {
  const { t } = useTranslation();
  const { remaining, start } = useCountdown(LEAD_IN_SECONDS);
  const announced = useRef<number | null>(null);

  useEffect(() => start(), [start]);
  useEffect(() => {
    if (announced.current === remaining) return;
    announced.current = remaining;
    if (remaining > 0) {
      beep('tick');
      say?.(String(remaining));
      return;
    }
    beep('end');
    vibrate('go');
    say?.(t('workout.speak.go'));
    onDone();
  }, [remaining, say, t, onDone]);

  return (
    <div className={styles.overlay} role="status" aria-label={t('workout.run.leadIn')}>
      <output className={styles.number} aria-live="off">
        {remaining > 0 ? remaining : t('workout.speak.go')}
      </output>
      <Button className={styles.cancel} onClick={onCancel}>
        {t('workout.run.leadInCancel')}
      </Button>
    </div>
  );
}

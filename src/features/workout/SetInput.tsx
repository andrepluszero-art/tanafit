import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { beep } from '@/lib/beep';
import { useCountdown } from '@/lib/useCountdown';
import { vibrate } from '@/lib/vibrate';

import type { Say } from './useVoice';
import styles from './Workout.module.css';

type Props = {
  /** What the set aims for. */
  target: number;
  /** Where the counter starts: the target, or the value being corrected. */
  initial: number;
  /** Highest allowed value: min(60, 2 × planned). */
  max: number;
  timed: boolean;
  /** A timed set starts with a countdown; a correction does not. */
  countdown: boolean;
  onConfirm: (value: number) => void;
  /** Speaks the countdown ("3, 2, 1"); does nothing when the voice is off. */
  say?: Say;
};

/** The one input of a set: a big +/- counter and one main button. */
export function SetInput({ target, initial, max, timed, countdown, onConfirm, say }: Props) {
  const { t } = useTranslation();
  const [value, setValue] = useState(Math.min(initial, max));
  const [ready, setReady] = useState(!(timed && countdown));
  const finishHold = useCallback(() => setReady(true), []);
  const unit = t(timed ? 'workout.run.unitSeconds' : 'workout.run.unitReps');

  if (!ready) return <Hold seconds={target} onDone={finishHold} unit={unit} say={say} />;

  const label =
    value === target
      ? t(timed ? 'workout.run.allDoneSeconds' : 'workout.run.allDone', { value })
      : t('workout.run.confirm', { value });
  return (
    <>
      <div className={styles.counter}>
        <Button
          aria-label={t('workout.run.less')}
          disabled={value <= 0}
          onClick={() => setValue((v) => Math.max(0, v - 1))}
        >
          −
        </Button>
        <output className={styles.value} aria-live="polite">
          {value}
        </output>
        <Button
          aria-label={t('workout.run.more')}
          disabled={value >= max}
          onClick={() => setValue((v) => Math.min(max, v + 1))}
        >
          +
        </Button>
      </div>
      <p className={styles.unit}>{unit}</p>
      <div className={styles.grow} />
      <Button variant="primary" className={styles.main} onClick={() => onConfirm(value)}>
        {label}
      </Button>
    </>
  );
}

/** Countdown of a timed set, with a beep at 3-2-1 and at zero. */
export function Hold({
  seconds,
  onDone,
  unit,
  say,
}: {
  seconds: number;
  onDone: () => void;
  unit: string;
  say?: Say;
}) {
  const { t } = useTranslation();
  const { remaining, start } = useCountdown(seconds);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!started) return;
    if (remaining > 0 && remaining <= 3) {
      beep('tick');
      say?.(String(remaining));
    }
    if (remaining === 0) {
      beep('end');
      vibrate('go');
      say?.(t('workout.speak.end'));
      onDone();
    }
  }, [started, remaining, onDone, say, t]);

  return (
    <>
      <output className={styles.value} aria-live="off">
        {remaining}
      </output>
      <p className={styles.unit}>{unit}</p>
      <div className={styles.grow} />
      {!started && (
        <Button
          variant="primary"
          className={styles.main}
          onClick={() => {
            start();
            setStarted(true);
            say?.(t('workout.speak.go'));
          }}
        >
          {t('workout.run.go')}
        </Button>
      )}
    </>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { beep } from '@/lib/beep';
import { useCountdown } from '@/lib/useCountdown';
import { vibrate } from '@/lib/vibrate';

import { LeadIn } from './LeadIn';
import { pickOptions } from './shared';
import type { Say } from './useVoice';
import styles from './Workout.module.css';

type Props = {
  /** What the set aims for. */
  target: number;
  /** Highest allowed value: min(60, 2 × planned). */
  max: number;
  timed: boolean;
  /** A timed set starts with a countdown; a correction does not. */
  countdown: boolean;
  onConfirm: (value: number) => void;
  /** Speaks the countdown ("3, 2, 1"); does nothing when the voice is off. */
  say?: Say;
};

/**
 * The one input of a set: a big "all done" button that is always on screen, and a small link for
 * "I did fewer" that opens a grid of numbers to tap once.
 */
export function SetInput({ target, max, timed, countdown, onConfirm, say }: Props) {
  const { t } = useTranslation();
  const [ready, setReady] = useState(!(timed && countdown));
  const [picking, setPicking] = useState<'fewer' | 'more' | null>(null);
  const finishHold = useCallback(() => setReady(true), []);
  const unit = t(timed ? 'workout.run.unitSeconds' : 'workout.run.unitReps');
  const all = Math.min(target, max);

  if (!ready) return <Hold seconds={target} onDone={finishHold} unit={unit} say={say} />;

  if (picking) {
    const more = picking === 'more';
    const values = pickOptions(all, max, timed, more);
    const title = t(timed ? 'workout.run.pickTitleSeconds' : 'workout.run.pickTitle');
    return (
      <>
        <p className={styles.setLabel}>{title}</p>
        <div className={styles.numbers} role="group" aria-label={title}>
          {values.map((value) => (
            <Button
              key={value}
              onClick={() => {
                setPicking(null);
                onConfirm(value);
              }}
            >
              {timed ? t('units.seconds', { value }) : value}
            </Button>
          ))}
        </div>
        <div className={styles.pickActions}>
          {!more && pickOptions(all, max, timed, true).length > 0 && (
            <Button variant="ghost" onClick={() => setPicking('more')}>
              {t(timed ? 'workout.run.moreSeconds' : 'workout.run.more')}
            </Button>
          )}
          <Button className={styles.main} onClick={() => setPicking(null)}>
            {t('workout.run.pickBack')}
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className={styles.grow} />
      <div className={styles.confirm}>
        <Button variant="primary" className={styles.main} onClick={() => onConfirm(all)}>
          {t(timed ? 'workout.run.allDoneSeconds' : 'workout.run.allDone', { value: all })}
        </Button>
        <Button variant="ghost" className={styles.fewer} onClick={() => setPicking('fewer')}>
          {t(timed ? 'workout.run.fewerSeconds' : 'workout.run.fewer')}
        </Button>
      </div>
    </>
  );
}

/**
 * A timed set: "Go" starts a 3-2-1-go countdown (voice and big numbers), then the countdown of the
 * set itself, with a beep at 3-2-1 and at zero, where the voice says "Done" and the phone vibrates.
 */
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
  const [phase, setPhase] = useState<'idle' | 'lead' | 'hold'>('idle');
  const started = phase === 'hold';
  const begin = useCallback(() => {
    start();
    setPhase('hold');
  }, [start]);
  const cancelLead = useCallback(() => setPhase('idle'), []);

  useEffect(() => {
    if (!started) return;
    if (remaining > 0 && remaining <= 3) {
      beep('tick');
      say?.(String(remaining), { queue: true });
    }
    if (remaining === 0) {
      beep('end');
      vibrate('go');
      // "Done", after the last number and never cut by what comes next (which also queues).
      say?.(t('workout.guided.speakFinished'), { queue: true });
      onDone();
    }
  }, [started, remaining, onDone, say, t]);

  return (
    <>
      {phase === 'lead' && <LeadIn say={say} onDone={begin} onCancel={cancelLead} />}
      <output className={styles.value} aria-live="off">
        {started && remaining === seconds ? t('workout.speak.go') : remaining}
      </output>
      <p className={styles.unit}>{unit}</p>
      <div className={styles.grow} />
      {phase === 'idle' && (
        <div className={styles.confirm}>
          <Button variant="primary" className={styles.main} onClick={() => setPhase('lead')}>
            {t('workout.run.go')}
          </Button>
        </div>
      )}
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { getStretch } from '@/data/stretches';
import { ExercisePhoto } from '@/features/exercise/ExercisePhoto';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { formatClock } from '@/i18n/format';
import { useWakeLock } from '@/lib/useWakeLock';
import { vibrate } from '@/lib/vibrate';

import { cueFor } from './cueFor';
import { type Say, useVoice } from './useVoice';
import styles from './Workout.module.css';

/** One timed move of a warm-up, a cool-down or a stretching routine. */
export type GuidedStep = { stretchId: string; seconds: number; perSide: boolean };

type Props = {
  steps: readonly GuidedStep[];
  /** Called after the last step is over. */
  onDone: () => void;
  /** A way out of the whole list; the button is hidden when this is not given. */
  onSkip?: () => void;
  skipLabel?: string;
  /** No "Next": every step runs its whole time (the warm-up of a minor). */
  locked?: boolean;
};

/**
 * Runs timed steps one after the other: name, photos, a big countdown and the voice. A step
 * moves on by itself when its time is over; "Next" moves on at once.
 */
export function GuidedSteps({ steps, onDone, onSkip, skipLabel, locked = false }: Props) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const voice = useVoice();
  useWakeLock(true);

  const step = steps[index];
  const stretch = step && getStretch(step.stretchId);

  // An empty list, or an unknown id, has nothing to show: go on.
  const missing = !step || !stretch;
  useEffect(() => {
    if (missing) onDone();
  }, [missing, onDone]);
  if (!step || !stretch) return null;

  const advance = () => {
    if (index + 1 >= steps.length) onDone();
    else setIndex(index + 1);
  };

  return (
    <div className={styles.screen}>
      <div className={styles.bar}>
        {onSkip && (
          <Button size="sm" onClick={onSkip}>
            {skipLabel}
          </Button>
        )}
        <Button
          size="sm"
          disabled={!voice.available}
          aria-pressed={voice.enabled}
          onClick={voice.toggle}
        >
          {t(voice.enabled ? 'workout.voice.on' : 'workout.voice.off')}
        </Button>
        <span>{t('workout.guided.step', { n: index + 1, total: steps.length })}</span>
      </div>
      <StepView
        key={index}
        step={step}
        onEnd={advance}
        onNext={locked ? undefined : advance}
        say={voice.say}
        locale={voice.locale}
      />
    </div>
  );
}

function StepView({
  step,
  onEnd,
  onNext,
  say,
  locale,
}: {
  step: GuidedStep;
  onEnd: () => void;
  onNext?: () => void;
  say: Say;
  locale: string;
}) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const stretch = getStretch(step.stretchId);
  const [left, setLeft] = useState(step.seconds);
  const [paused, setPaused] = useState(false);
  // The name of a new step takes the focus, so screen readers announce it.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const switched = step.perSide && left <= step.seconds / 2;

  // The clock counts whole seconds while it is not paused.
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [paused]);

  const ended = left <= 0;
  useEffect(() => {
    if (!ended) return;
    vibrate('go');
    onEnd();
    // Runs once: the step is replaced right after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);

  // What is said when the step appears, and again when it is time to change side.
  const opening = useRef(
    [stretch && text.name(stretch), stretch && cueFor(stretch.id, locale)]
      .filter(Boolean)
      .join('. '),
  );
  useEffect(() => say(opening.current), [say]);
  useEffect(() => {
    if (switched) say(t('workout.guided.switchSide'));
  }, [switched, say, t]);

  if (!stretch) return null;
  const steps = text.instructions(stretch);
  return (
    <div className={styles.rest} role="timer" aria-label={t('session.timer.label')}>
      <h1 className={styles.name} tabIndex={-1} ref={heading}>
        {text.name(stretch)}
      </h1>
      <ExercisePhoto exercise={stretch} large className={styles.photo} />
      {step.perSide && (
        <p className={styles.setLabel}>{t('workout.guided.side', { n: switched ? 2 : 1 })}</p>
      )}
      <output className={styles.value} aria-live="off">
        {formatClock(left)}
      </output>
      {switched && !paused && (
        <p className={styles.notice} role="status">
          {t('workout.guided.switchSide')}
        </p>
      )}
      {paused && (
        <p className={styles.notice} role="status">
          {t('workout.guided.paused')}
        </p>
      )}
      <details className={styles.howTo}>
        <summary>{t('workout.guided.howTo')}</summary>
        <ol lang={steps.lang}>
          {steps.items.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      </details>
      {onNext && (
        <Button variant="primary" className={styles.main} onClick={onNext}>
          {t('workout.guided.next')}
        </Button>
      )}
      <Button onClick={() => setPaused(!paused)}>
        {t(paused ? 'workout.guided.resume' : 'workout.guided.pause')}
      </Button>
    </div>
  );
}

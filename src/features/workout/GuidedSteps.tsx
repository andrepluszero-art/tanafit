import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { getStretch } from '@/data/stretches';
import { type GuidedStep, WARM_COOL } from '@/engine';
import { ExercisePhoto } from '@/features/exercise/ExercisePhoto';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { formatClock } from '@/i18n/format';
import { useWakeLock } from '@/lib/useWakeLock';
import { vibrate } from '@/lib/vibrate';
import { isSpeaking } from '@/lib/voice';

import {
  announcementFor,
  announceSeconds,
  CHARS_PER_SECOND,
  COUNT_SECONDS,
  firstSentence,
} from './announcement';
import { cueFor } from './cueFor';
import { type Say, useVoice } from './useVoice';
import styles from './Workout.module.css';

/** The technique tip comes this many seconds after the start of the move. stima */
const TIP_AT = 5;
/** The short explanation left out of the announcement is said this many seconds after "go". stima */
const EXPLANATION_AT = 1;
/** Steps shorter than this get no tip. stima */
const TIP_MIN_SECONDS = 20;
/** Seconds of margin kept free before the end of a step (and of a side). stima */
const TIP_MARGIN = 5;

export type { GuidedStep };

type Props = {
  steps: readonly GuidedStep[];
  /** Called after the last step is over. */
  onDone: () => void;
  /** A way out of the whole list; the button is hidden when this is not given. */
  onSkip?: () => void;
  skipLabel?: string;
  /** No "Next": every step runs its whole time (the warm-up of a minor). */
  locked?: boolean;
  /** Said when the last step is over, instead of a plain "Done" (the end of the cool-down). */
  endLine?: string;
};

/**
 * Runs timed steps one after the other. Before every step, the first included, a preparation:
 * name, photo and short explanation of the next move, the voice announcing it ("Done. Next
 * exercise: ..."), then "3, 2, 1, go"; "I'm ready" skips the wait. Then the step: name, photos, a
 * big countdown and the voice. A step moves on by itself when its time is over; "Next" moves on at
 * once. Between the left and the right side of a move there is no preparation but a short pause
 * ("Switch sides" and a short "3, 2, 1"); a step that reverses says so halfway through. The preparation lasts as long as the announcement (estimated from the length of the text,
 * at least 5 s), and the time of the step starts only after "go".
 */
export function GuidedSteps({ steps, onDone, onSkip, skipLabel, locked = false, endLine }: Props) {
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
    if (index + 1 < steps.length) {
      setIndex(index + 1);
      return;
    }
    // The last step is over: say so, so that nobody stays in position not knowing (the next
    // steps start with "Done" in their announcement). Kept when this screen goes away.
    voice.say(endLine ?? t('workout.guided.speakFinished'), { queue: true, keep: true });
    onDone();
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
        first={index === 0}
        step={step}
        switching={step.side === 'right' && steps[index - 1]?.stretchId === step.stretchId}
        onEnd={advance}
        onNext={locked ? undefined : advance}
        say={voice.say}
        locale={voice.locale}
        voiceOn={voice.enabled}
      />
    </div>
  );
}

/** The short explanation of a move: the spoken cue (Italian) or its first instructions. */
function explanationOf(
  stretchId: string,
  locale: string,
  items: readonly string[],
): { text: string; spoken: string; lang?: string } {
  const cue = cueFor(stretchId, locale);
  return cue
    ? { text: cue, spoken: cue, lang: 'it' }
    : { text: items.slice(0, 2).join(' '), spoken: items[0] ?? '' };
}

function StepView({
  first,
  switching,
  step,
  onEnd,
  onNext,
  say,
  locale,
  voiceOn,
}: {
  first: boolean;
  /** The right side of the move just done on the left: a short pause instead of the preparation. */
  switching: boolean;
  step: GuidedStep;
  onEnd: () => void;
  onNext?: () => void;
  say: Say;
  locale: string;
  voiceOn: boolean;
}) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const stretch = getStretch(step.stretchId);
  const [left, setLeft] = useState(step.seconds);
  const [paused, setPaused] = useState(false);
  // Seconds of the preparation gone by, whole, while it is not paused.
  const [prepared, setPrepared] = useState(0);
  // Bumped by "I'm ready", so the clock restarts and the "3" lasts a whole second.
  const [restart, setRestart] = useState(0);
  // The name of a new step takes the focus, so screen readers announce it.
  const heading = useRef<HTMLHeadingElement>(null);

  const instructions = stretch ? text.instructions(stretch) : undefined;
  const explanation = stretch
    ? explanationOf(stretch.id, locale, instructions?.items ?? [])
    : { text: '', spoken: '' };
  // A move that starts on one side says which, so the person is in position before the "3, 2, 1".
  const startSide = !switching && step.side ? step.side : undefined;
  const named = stretch
    ? startSide
      ? t('workout.guided.speakNextSide', {
          name: text.name(stretch),
          side: t(
            startSide === 'left' ? 'workout.guided.speakSideLeft' : 'workout.guided.speakSideRight',
          ),
        })
      : t('workout.guided.speakNext', { name: text.name(stretch), text: '' }).trim()
    : '';
  // Said aloud: only the first sentence of the explanation (the whole text stays on screen).
  const announcement = switching
    ? t('workout.guided.switchSide')
    : stretch
      ? announcementFor(first ? '' : t('workout.guided.speakFinished'), named, explanation.spoken)
      : '';
  // With the voice off the wait is the minimum; the voice waits as long as the text takes (at most 7 s).
  const [announce] = useState(() =>
    switching
      ? WARM_COOL.sideSwitchSeconds - COUNT_SECONDS
      : announceSeconds(announcement, voiceOn),
  );
  const running = prepared >= announce + COUNT_SECONDS;
  const counting = !running && prepared >= announce;
  useEffect(() => heading.current?.focus(), [running]);
  const reversed = running && step.reverse && left <= step.seconds / 2;

  // One clock: the preparation first, then the step itself.
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      if (running) setLeft((s) => Math.max(0, s - 1));
      // The "3, 2, 1" never starts over the announcement: the wait holds while the voice speaks.
      else setPrepared((p) => (p + 1 === announce && isSpeaking() ? p : p + 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [paused, running, restart, announce]);

  const ended = running && left <= 0;
  useEffect(() => {
    if (!ended) return;
    vibrate('go');
    onEnd();
    // Runs once: the step is replaced right after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);

  // What is said: the announcement, "3, 2, 1, go", a tip, and when it is time to change side.
  const opening = useRef(announcement);
  useEffect(() => say(opening.current), [say]);
  useEffect(() => {
    if (counting) say(String(announce + COUNT_SECONDS - prepared));
  }, [counting, prepared, announce, say]);
  useEffect(() => {
    if (running) say(t('workout.speak.go'));
  }, [running, say, t]);
  useEffect(() => {
    if (reversed) {
      say(t('workout.guided.reverse'));
      vibrate('go');
    }
  }, [reversed, say, t]);

  // One tip of technique, taken from the texts of the move (never invented). When the short
  // explanation did not fit in the announcement, it is the tip, said right after "go"; otherwise a
  // line of the instructions a few seconds in. It must be finished before the change of side and
  // before the last seconds, and the step must be long enough.
  const explanationLater =
    !switching && explanation.spoken && !announcement.includes(explanation.spoken);
  // The right side repeats the move just explained: no tip.
  const tip = switching
    ? undefined
    : explanationLater
      ? firstSentence(explanation.spoken)
      : instructions?.items[2];
  const tipAt = explanationLater ? EXPLANATION_AT : TIP_AT;
  const tipFits =
    !!tip &&
    step.seconds >= TIP_MIN_SECONDS &&
    tipAt + Math.ceil(tip.length / CHARS_PER_SECOND) + TIP_MARGIN <=
      (step.reverse ? step.seconds / 2 : step.seconds);
  const elapsed = step.seconds - left;
  useEffect(() => {
    if (running && tipFits && elapsed === tipAt && tip) say(tip);
  }, [running, tipFits, elapsed, tipAt, tip, say]);

  if (!stretch) return null;
  if (!running) {
    return (
      <div className={styles.rest} role="timer" aria-label={t('workout.guided.prepare')}>
        <p className={styles.secondary}>
          {switching
            ? t('workout.guided.switchSide')
            : `${t('workout.guided.prepare')} · ${t('workout.guided.nextExercise')}`}
        </p>
        <h1 className={styles.name} tabIndex={-1} ref={heading}>
          {text.name(stretch)}
        </h1>
        <ExercisePhoto exercise={stretch} large className={styles.photo} />
        {startSide && (
          <p className={styles.setLabel}>
            {t(startSide === 'left' ? 'workout.guided.sideLeft' : 'workout.guided.sideRight')}
          </p>
        )}
        {!switching && (
          <p className={styles.secondary} lang={explanation.lang ?? instructions?.lang}>
            {explanation.text}
          </p>
        )}
        {counting && (
          <output className={styles.value} aria-live="off">
            {announce + COUNT_SECONDS - prepared}
          </output>
        )}
        {paused && (
          <p className={styles.notice} role="status">
            {t('workout.guided.paused')}
          </p>
        )}
        {!counting && (
          <Button
            variant="primary"
            className={styles.main}
            onClick={() => {
              setPrepared(announce);
              setRestart((r) => r + 1);
            }}
          >
            {t('workout.guided.ready')}
          </Button>
        )}
        <Button onClick={() => setPaused(!paused)}>
          {t(paused ? 'workout.guided.resume' : 'workout.guided.pause')}
        </Button>
      </div>
    );
  }
  const steps = text.instructions(stretch);
  return (
    <div className={styles.rest} role="timer" aria-label={t('session.timer.label')}>
      <h1 className={styles.name} tabIndex={-1} ref={heading}>
        {text.name(stretch)}
      </h1>
      <ExercisePhoto exercise={stretch} large className={styles.photo} />
      {step.side && (
        <p className={styles.setLabel}>
          {t(step.side === 'left' ? 'workout.guided.sideLeft' : 'workout.guided.sideRight')}
        </p>
      )}
      <output className={styles.value} aria-live="off">
        {formatClock(left)}
      </output>
      {reversed && !paused && (
        <p className={styles.notice} role="status">
          {t('workout.guided.reverse')}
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

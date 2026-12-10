import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import {
  adjustAfterSet,
  changesAfter,
  type EndFeedback,
  levelChanges,
  levelsAt,
  type LoadedSession,
  type NextSessionChange,
} from '@/engine';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { PartnerOpenChoice } from '@/features/pair/PartnerOpenChoice';
import { requestCelebration } from '@/features/plan/celebrationStore';
import { useSessionLabels } from '@/features/plan/useSessionLabels';
import { ShareSheet } from '@/features/social/ShareSheet';
import { navigate } from '@/lib/router';
import { workoutContext } from '@/social/messages';
import { actions, CATALOG, plannedTarget, sessionProgress, useAppStore, usePlan } from '@/store';

import { CoolDown } from './CoolDown';
import { SetInput } from './SetInput';
import { clampMinutes, plannedWithWarmUp } from './shared';
import { useCoolDownPlan } from './useCoolDownPlan';
import styles from './Workout.module.css';

/** Largest value of a set, whatever the plan says: the same cap as `logSet`. stima (spec v2 §7.1) */
const MAX_SET = 60;

const ANSWERS: readonly EndFeedback[] = ['easy', 'ok', 'hard'];

/** The changes that have a sentence (reason.kind); "none" is never listed. */
const SENTENCES = new Set([
  'hard.dropSet',
  'hard.fewerReps',
  'easy.plusOneRep',
  'underTarget.dropSet',
]);

type Props = {
  session: LoadedSession;
  startedAt: number;
  /** Used instead of the measured time, for a workout saved after it stayed open overnight. */
  minutes?: number;
  /** The set logged last, which can still be corrected from here. */
  last?: { exerciseId: string; set: number };
  /** Exercises skipped during the workout: they stay out when a set is corrected. */
  skipped?: readonly string[];
};

/** End of a workout: saves it by itself, asks "Easy / Just right / Hard" and says what changes next time. */
const NONE_SKIPPED: readonly string[] = [];

export function FinishView({ session, startedAt, minutes, last, skipped = NONE_SKIPPED }: Props) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const labels = useSessionLabels();
  const { plan } = usePlan();
  const state = useAppStore((store) => store.state);
  const setLogs = useAppStore((store) => store.setLogs);
  const workout = useAppStore((store) => store.workouts.find((w) => w.id === `s:${session.id}`));
  const [sharing, setSharing] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [cooling, setCooling] = useState<'idle' | 'running' | 'done'>('idle');
  const progress = sessionProgress(session, setLogs);
  const feedback = state.endFeedback[session.id] ?? null;

  // Saved once, on arrival: finishing does nothing when no workout is running, so a repeat is harmless.
  useEffect(() => {
    // Exercises skipped (or never started) stay out of the history: marking the session done
    // without them would record these as done as planned.
    const now = useAppStore.getState().state;
    if (now.active && !now.done[session.id]) actions.completeSession(session.id, skipped);
    actions.finishWorkout({
      now: Date.now(),
      rpe: null,
      minutes: minutes ?? clampMinutes(startedAt, plannedWithWarmUp(session)),
      label: labels.name(session),
    });
  }, [minutes, startedAt, session, labels, skipped]);

  // Levels at this session against the levels now: what went up because of it.
  const levelNotices = useMemo(() => {
    const before = levelsAt(state.profile, session.id);
    const after = levelsAt(state.profile, '9999-12-31');
    return levelChanges(before, after, CATALOG, state).map((change) => {
      const oldExercise = change.oldExerciseId ? CATALOG.byId.get(change.oldExerciseId) : undefined;
      const newExercise = change.newExerciseId ? CATALOG.byId.get(change.newExerciseId) : undefined;
      const base = { zone: t(`zones.${change.zone}`), level: change.to };
      return {
        key: change.zone,
        line:
          oldExercise && newExercise
            ? t('levelChange.swapped', {
                ...base,
                oldExercise: text.name(oldExercise),
                newExercise: text.name(newExercise),
              })
            : t('levelChange.same', base),
      };
    });
  }, [state, session.id, t, text]);

  // The sets done well under the plan today (each one lowered the following sets).
  const lowered = session.items.flatMap((item) => {
    const exercise = CATALOG.byId.get(item.exerciseId);
    const planned = plannedTarget(state, session.id, item.exerciseId);
    if (!exercise || planned === undefined) return [];
    const timed = item.prescription.type === 'timed';
    const done = (setLogs[session.id]?.[item.exerciseId] ?? []).filter(
      (reps): reps is number =>
        reps !== null && adjustAfterSet(planned, reps, timed).reason !== 'asPlanned',
    );
    if (done.length === 0) return [];
    return [
      {
        key: item.key,
        line: t(timed ? 'workout.end.loweredItemSeconds' : 'workout.end.loweredItem', {
          name: text.name(exercise),
          done: done.join(', '),
          planned,
        }),
      },
    ];
  });

  // What the next session to be done will have, and why.
  const next = changesAfter(plan.sessions, session.id, state);
  const changes: NextSessionChange[] = next?.changes.map((c) => c.change) ?? [];
  const sentences = [
    ...new Set(changes.map((c) => `${c.reason}.${c.kind}`).filter((key) => SENTENCES.has(key))),
  ];
  const showNext = feedback !== null || sentences.length > 0;

  // The last set of the workout can still be corrected: it is logged again and everything is recomputed.
  const lastItem = last && session.items.find((item) => item.exerciseId === last.exerciseId);
  const lastPlanned = last && plannedTarget(state, session.id, last.exerciseId);
  const lastDone = last ? (setLogs[session.id]?.[last.exerciseId]?.[last.set] ?? null) : null;
  const lastTimed = lastItem?.prescription.type === 'timed';

  // A completed cool-down adds its minutes to the saved workout (see CoolDown).
  const { steps: coolDown, minutes: coolMinutes } = useCoolDownPlan(session);
  const coolDone = cooling === 'done' || workout?.coolDown !== undefined;

  if (cooling === 'running') {
    return (
      <CoolDown
        session={session}
        onDone={() => setCooling('done')}
        onSkip={() => setCooling('idle')}
      />
    );
  }

  return (
    <div className={styles.screen}>
      <h1 className={styles.name}>{labels.name(session)}</h1>
      {/* Done alone while the partner has a couple workout open on it: theirs to save or discard. */}
      <PartnerOpenChoice sessionId={session.id} card />
      {workout && (
        <p className={styles.notice} role="status">
          {t('workout.end.saved')}
        </p>
      )}
      {workout && (
        <p className={styles.dose}>
          {t('workout.end.summary', {
            minutes: workout.minutes,
            done: progress.done,
            total: progress.total,
          })}
        </p>
      )}

      {last && lastItem && lastPlanned !== undefined && lastDone !== null && fixing && (
        <>
          <p className={styles.setLabel}>{t('workout.end.fixLast')}</p>
          <SetInput
            target={lastPlanned}
            max={Math.min(MAX_SET, 2 * lastPlanned)}
            timed={lastTimed}
            countdown={false}
            onConfirm={(value) => {
              actions.logSet(session.id, last.exerciseId, last.set, value, skipped);
              setFixing(false);
            }}
          />
        </>
      )}

      <p className={styles.setLabel}>{t('workout.end.question')}</p>
      <div className={styles.adjust}>
        {ANSWERS.map((answer) => (
          <Button
            key={answer}
            variant={feedback === answer ? 'primary' : 'default'}
            aria-pressed={feedback === answer}
            onClick={() => actions.setEndFeedback(session.id, feedback === answer ? null : answer)}
          >
            {t(`workout.end.${answer}`)}
          </Button>
        ))}
      </div>

      {showNext && (
        <div className={styles.actions}>
          {sentences.length > 0 ? (
            sentences.map((key) => (
              <p key={key} className={styles.dose}>
                {t(`workout.end.next.${key}`)}
              </p>
            ))
          ) : (
            <p className={styles.dose}>{t('workout.end.next.none')}</p>
          )}
        </div>
      )}

      {lowered.length > 0 && (
        <div className={styles.actions}>
          <p className={styles.setLabel}>{t('workout.end.lowered')}</p>
          {lowered.map(({ key, line }) => (
            <p key={key} className={styles.secondary}>
              {line}
            </p>
          ))}
        </div>
      )}

      {levelNotices.map(({ key, line }) => (
        <p key={key} className={styles.notice}>
          {line}
        </p>
      ))}

      {coolDown.length > 0 && (
        <div className={styles.actions}>
          <p className={styles.setLabel}>{t('workout.cooldown.title', { minutes: coolMinutes })}</p>
          {coolDone ? (
            <p className={styles.notice} role="status">
              {t('workout.cooldown.done')}
            </p>
          ) : (
            <>
              <p className={styles.secondary}>{t('workout.cooldown.body')}</p>
              <Button onClick={() => setCooling('running')}>{t('workout.cooldown.start')}</Button>
            </>
          )}
        </div>
      )}

      <div className={styles.grow} />
      {last && lastDone !== null && !fixing && (
        <Button onClick={() => setFixing(true)}>{t('workout.end.fixLast')}</Button>
      )}
      {workout && <Button onClick={() => setSharing(true)}>{t('workout.end.share')}</Button>}
      <Button
        variant="primary"
        className={styles.main}
        onClick={() => {
          requestCelebration(`s:${session.id}`);
          navigate({ name: 'plan' });
        }}
      >
        {t('workout.end.done')}
      </Button>

      {sharing && workout && (
        <ShareSheet
          kind="finish"
          // Short on purpose: no calories, effort or session name. stima (spec v2 §9.4)
          context={{ minutes: workoutContext(workout).minutes }}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}

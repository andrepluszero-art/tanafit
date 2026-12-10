import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import {
  changesAfter,
  type EndFeedback,
  levelChanges,
  levelsAt,
  type LoadedSession,
  type NextSessionChange,
} from '@/engine';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { PersonBadge } from '@/features/person/PersonBadge';
import { type PersonLabel, usePeople } from '@/features/person/usePerson';
import { requestCelebration } from '@/features/plan/celebrationStore';
import { useSessionLabels } from '@/features/plan/useSessionLabels';
import { ShareSheet } from '@/features/social/ShareSheet';
import { CoolDown } from '@/features/workout/CoolDown';
import { SetInput } from '@/features/workout/SetInput';
import { clampMinutes, plannedWithWarmUp } from '@/features/workout/shared';
import { useCoolDownPlan } from '@/features/workout/useCoolDownPlan';
import styles from '@/features/workout/Workout.module.css';
import { navigate } from '@/lib/router';
import {
  actionsFor,
  CATALOG,
  engineState,
  type Person,
  plannedTarget,
  sessionProgress,
  useAppStore,
  usePlanFor,
} from '@/store';

import pair from './PairFinishView.module.css';
import type { PairFinish } from './PairWorkoutScreen';
import { PEOPLE } from './turns';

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

type Props = PairFinish & { session: LoadedSession; partnerSession: LoadedSession };

/**
 * End of a pair workout: saves it for both people with the same duration, one row per person with
 * the sets done and their own "Easy / Just right / Hard", the shared cool-down and one message.
 */
export function PairFinishView({
  session,
  partnerSession,
  startedAt,
  minutes,
  last,
  skipped,
}: Props) {
  const { t } = useTranslation();
  const labels = useSessionLabels();
  const people = usePeople();
  const workouts = useAppStore((store) => store.workouts);
  const partnerWorkouts = useAppStore((store) => store.partner?.workouts);
  const meLogs = useAppStore((store) => store.setLogs);
  const p2Logs = useAppStore((store) => store.partner?.setLogs);
  const [sharing, setSharing] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [cooling, setCooling] = useState<'idle' | 'running' | 'done'>('idle');
  // One duration for both, fixed on arrival.
  const [total] = useState(
    () => minutes ?? clampMinutes(startedAt, plannedWithWarmUp(session, partnerSession)),
  );

  // Saved once, on arrival: finishing does nothing for a person with no workout running.
  useEffect(() => {
    const { state, partner } = useAppStore.getState();
    for (const person of PEOPLE) {
      // Each person's own skipped exercises stay out of their history: marking the session done
      // without them would record these as done as planned.
      const theirs = person === 'p2' ? partner?.state : state;
      if (theirs?.active && !theirs.done[session.id])
        actionsFor(person).completeSession(session.id, skipped[person]);
      actionsFor(person).finishWorkout({
        now: Date.now(),
        rpe: null,
        minutes: total,
        label: labels.name(session),
      });
    }
  }, [total, session, labels, skipped]);

  const saved = workouts.find((w) => w.id === `s:${session.id}`);
  const partnerSaved = partnerWorkouts?.find((w) => w.id === `s:${session.id}`);
  const { steps: coolDown, minutes: coolMinutes } = useCoolDownPlan(session, partnerSession);
  const coolDone = cooling === 'done' || saved?.coolDown !== undefined;

  const fixPerson = last?.person;
  const fixSession = fixPerson === 'p2' ? partnerSession : session;
  const fixItem = last && fixSession.items.find((item) => item.exerciseId === last.exerciseId);
  const fixState = useAppStore((store) =>
    fixPerson === 'p2' ? (store.partner?.state ?? store.state) : store.state,
  );
  const fixPlanned = last && plannedTarget(fixState, session.id, last.exerciseId);
  const fixDone = last
    ? ((fixPerson === 'p2' ? p2Logs : meLogs)?.[session.id]?.[last.exerciseId]?.[last.set] ?? null)
    : null;

  if (cooling === 'running') {
    return (
      <CoolDown
        session={session}
        partnerSession={partnerSession}
        people={PEOPLE}
        onDone={() => setCooling('done')}
        onSkip={() => setCooling('idle')}
      />
    );
  }

  return (
    <div className={styles.screen}>
      <h1 className={styles.name}>{t('pair.end.title', { minutes: total })}</h1>
      {saved && (
        <p className={styles.notice} role="status">
          {t('pair.end.saved')}
        </p>
      )}

      <p className={styles.setLabel}>{t('workout.end.question')}</p>
      {PEOPLE.map((person) => (
        <PersonRow
          key={person}
          person={person}
          label={person === 'p2' && people.p2 ? people.p2 : people.me}
          session={person === 'p2' ? partnerSession : session}
          sessionId={session.id}
        />
      ))}

      {last && fixItem && fixPlanned !== undefined && fixDone !== null && fixing && (
        <div className={styles.actions}>
          <p className={styles.setLabel}>{t('workout.end.fixLast')}</p>
          <SetInput
            target={fixPlanned}
            max={Math.min(MAX_SET, 2 * fixPlanned)}
            timed={fixItem.prescription.type === 'timed'}
            countdown={false}
            onConfirm={(value) => {
              actionsFor(last.person).logSet(
                session.id,
                last.exerciseId,
                last.set,
                value,
                skipped[last.person],
              );
              setFixing(false);
            }}
          />
        </div>
      )}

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
      {last && fixDone !== null && !fixing && (
        <Button onClick={() => setFixing(true)}>{t('workout.end.fixLast')}</Button>
      )}
      {saved && partnerSaved && people.p2 && (
        <Button onClick={() => setSharing(true)}>{t('workout.end.share')}</Button>
      )}
      <Button
        variant="primary"
        className={styles.main}
        onClick={() => {
          requestCelebration(`s:${session.id}`, true);
          navigate({ name: 'plan' });
        }}
      >
        {t('workout.end.done')}
      </Button>

      {sharing && saved && people.p2 && (
        // One message for the couple: the names and the minutes, no calories or effort.
        <ShareSheet
          kind="pair"
          context={{ minutes: total, partner: people.p2.name }}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}

/** One person of the pair: sets done, their own answer and what it changes for their next session. */
function PersonRow({
  person,
  label,
  session,
  sessionId,
}: {
  person: Person;
  label: PersonLabel;
  session: LoadedSession;
  sessionId: LoadedSession['id'];
}) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const state = useAppStore((store) =>
    person === 'p2' ? (store.partner?.state ?? store.state) : store.state,
  );
  const logs = useAppStore((store) =>
    person === 'p2' ? (store.partner?.setLogs ?? {}) : store.setLogs,
  );
  const { plan } = usePlanFor(person);
  const feedback = state.endFeedback[sessionId] ?? null;
  const progress = sessionProgress(session, logs);

  const next = changesAfter(plan.sessions, sessionId, state);
  const changes: NextSessionChange[] = next?.changes.map((c) => c.change) ?? [];
  const sentences = [
    ...new Set(changes.map((c) => `${c.reason}.${c.kind}`).filter((key) => SENTENCES.has(key))),
  ];

  // Levels at this session against the levels now: what went up because of it.
  const levelNotices = useMemo(() => {
    const before = levelsAt(state.profile, sessionId);
    const after = levelsAt(state.profile, '9999-12-31');
    return levelChanges(before, after, CATALOG, engineState(state)).map((change) => {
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
  }, [state, sessionId, t, text]);

  return (
    <section className={pair.row} aria-label={label.name}>
      <div className={pair.head}>
        <PersonBadge person={label} />
        <span className={styles.dose}>
          {t('pair.end.sets', { done: progress.done, total: progress.total })}
        </span>
      </div>
      <div
        className={styles.adjust}
        role="group"
        aria-label={t('pair.end.feedbackFor', { name: label.name })}
      >
        {ANSWERS.map((answer) => (
          <Button
            key={answer}
            variant={feedback === answer ? 'primary' : 'default'}
            aria-pressed={feedback === answer}
            onClick={() =>
              actionsFor(person).setEndFeedback(sessionId, feedback === answer ? null : answer)
            }
          >
            {t(`workout.end.${answer}`)}
          </Button>
        ))}
      </div>
      {(feedback !== null || sentences.length > 0) &&
        (sentences.length > 0 ? (
          sentences.map((key) => (
            <p key={key} className={styles.secondary}>
              {t(`workout.end.next.${key}`)}
            </p>
          ))
        ) : (
          <p className={styles.secondary}>{t('workout.end.next.none')}</p>
        ))}
      {levelNotices.map(({ key, line }) => (
        <p key={key} className={styles.notice}>
          {line}
        </p>
      ))}
    </section>
  );
}

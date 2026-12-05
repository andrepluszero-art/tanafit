import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button, ButtonLink, IconLink } from '@/components/Button';
import { Disclosure } from '@/components/Disclosure';
import { Icon } from '@/components/Icon';
import { Muted, Page } from '@/components/Layout';
import { ProgressRing } from '@/components/ProgressRing';
import { Stopwatch } from '@/components/Stopwatch';
import type { IsoDate, LoadedSession } from '@/engine';
import { mateIndex, nextOccurrence } from '@/engine';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { useCoupleOpenSession } from '@/features/person/useCouple';
import { MissedBanner } from '@/features/plan/MissedBanner';
import { useSessionLabels } from '@/features/plan/useSessionLabels';
import { ProgressDetails } from '@/features/progress/ProgressDetails';
import { ShareSheet } from '@/features/social/ShareSheet';
import { CoolDown } from '@/features/workout/CoolDown';
import { FinishView } from '@/features/workout/FinishView';
import { useCoolDownPlan } from '@/features/workout/useCoolDownPlan';
import { useFormat } from '@/i18n/useFormat';
import { navigate, routeHref } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import type { MessageKind } from '@/social/messages';
import {
  actions,
  CATALOG,
  completedSets,
  isMissed,
  sessionProgress,
  useAppStore,
  usePlan,
} from '@/store';

import { DiscardDialog } from './DiscardDialog';
import { EffortNote } from './EffortNote';
import { ExerciseCard, RandomSwapButton } from './ExerciseCard';
import { SessionNotices } from './SessionNotices';
import styles from './SessionScreen.module.css';
import { useRandomSwap } from './useRandomSwap';

export function SessionScreen({ sessionId }: { sessionId: IsoDate }) {
  const { plan } = usePlan();
  const session = plan.sessions.find((candidate) => candidate.id === sessionId);

  // A session can disappear when the schedule changes; go back to the plan then.
  useEffect(() => {
    if (!session) navigate({ name: 'plan' }, { replace: true });
  }, [session]);

  return session ? <Workout session={session} sessions={plan.sessions} /> : null;
}

function Workout({
  session,
  sessions,
}: {
  session: LoadedSession;
  sessions: readonly LoadedSession[];
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const labels = useSessionLabels();
  const text = useExerciseText();
  const randomSwap = useRandomSwap(session);
  const today = useToday();
  const done = useAppStore((store) => !!store.state.done[session.id]);
  const skipped = useAppStore((store) => !!store.state.skipped[session.id]);
  const missed = useAppStore((store) => isMissed(session, store.state, today));
  const setLogs = useAppStore((store) => store.setLogs);
  const weeks = useAppStore((store) => store.state.schedule.weeks);
  const active = useAppStore((store) => store.state.active);
  const together = useCoupleOpenSession();
  // Set when the user concludes the workout from here: the end screen stays up after it is saved.
  const [discarding, setDiscarding] = useState(false);
  const [finished, setFinished] = useState<number | null>(null);
  const [cooling, setCooling] = useState(false);
  const workout = useAppStore((store) => store.workouts.find((w) => w.id === `s:${session.id}`));
  const coolPlan = useCoolDownPlan(session);
  const [sharing, setSharing] = useState<{
    kind: MessageKind;
    context: Parameters<typeof ShareSheet>[0]['context'];
  } | null>(null);
  const running = active?.kind === 'strength' && active.sessionId === session.id ? active : null;
  const progress = sessionProgress(session, setLogs);

  const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  if (finished !== null) return <FinishView session={session} startedAt={finished} />;
  if (cooling) {
    return (
      <CoolDown
        session={session}
        onDone={() => setCooling(false)}
        onSkip={() => setCooling(false)}
      />
    );
  }
  // After a reload the end screen is gone: a workout done today can still get its cool-down.
  const canCoolDown =
    !active &&
    workout?.date === today &&
    workout.coolDown === undefined &&
    coolPlan.steps.length > 0;

  return (
    <Page>
      <header className={styles.header}>
        <IconLink href={routeHref({ name: 'plan' })} label={t('session.back')}>
          <Icon name="back" />
        </IconLink>
        <div className={styles.titles}>
          <h1 className={styles.title}>{labels.name(session)}</h1>
          <p className={styles.summary}>
            {progress.done >= progress.total
              ? t('session.progress.allDone', { total: progress.total })
              : t('session.progress.set', { current: progress.done + 1, total: progress.total })}
            {done && ` · ${t('session.doneMark')}`}
          </p>
        </div>
        <ProgressRing
          value={progress.done}
          max={progress.total}
          label={t('session.progress.ring', { percent })}
        />
      </header>

      <Muted small>
        {t('session.summary', {
          week: session.week + 1,
          phase: labels.phase(session),
          sets: t('session.workingSets', { count: progress.total }),
        })}{' '}
        · {labels.focus(session)} · {format.date(session.date)} ·{' '}
        {t('plan.hero.about', { minutes: session.minutes })}
      </Muted>

      {missed && (
        <MissedBanner session={session} sessions={sessions} today={today} context="session" />
      )}
      {skipped && (
        <Banner
          role="status"
          actions={
            <Button size="sm" onClick={() => actions.unskipSession(session.id)}>
              {t('missed.restore')}
            </Button>
          }
        >
          <strong>{t('missed.skippedTitle')}</strong> {t('missed.skippedBody')}
        </Banner>
      )}

      {running && <Stopwatch startedAt={running.startedAt} />}
      {running && (
        <ButtonLink
          block
          href={routeHref({
            name: together === session.id ? 'coppia' : 'allenamento',
            sessionId: session.id,
          })}
        >
          {t('workout.resume')}
        </ButtonLink>
      )}
      {running && (
        <Button
          block
          onClick={() => setSharing({ kind: 'start', context: { what: labels.name(session) } })}
        >
          {t('social.tellDen')}
        </Button>
      )}
      {!active && !done && (
        <ButtonLink
          variant="primary"
          block
          href={routeHref({ name: 'allenamento', sessionId: session.id })}
        >
          <Icon name="play" />
          {t('workout.start')}
        </ButtonLink>
      )}
      {active && !running && <Muted small>{t('workout.busy')}</Muted>}
      {canCoolDown && (
        <Button block onClick={() => setCooling(true)}>
          {t('workout.cooldown.title', { minutes: coolPlan.minutes })}
        </Button>
      )}

      <EffortNote session={session} />
      <SessionNotices session={session} />
      <Muted small>{t('session.warmup')}</Muted>
      {session.items.some((i) => i.group !== undefined) && (
        <Muted small>{t('session.alternateExplain')}</Muted>
      )}

      {session.items.map((item, index) => {
        const exercise = CATALOG.byId.get(item.exerciseId);
        if (!exercise) return null;
        const undo = randomSwap.undoFor(item);
        const replaced = undo && CATALOG.byId.get(undo.from);
        const complete = completedSets(setLogs, session.id, item) >= item.sets;
        const mate = mateIndex(session.items, index);
        const mateExercise =
          mate === undefined ? undefined : CATALOG.byId.get(session.items[mate]?.exerciseId ?? '');
        const upcoming = nextOccurrence(sessions, session.id, item.exerciseId);
        const upcomingDose =
          upcoming &&
          [
            text.dose(upcoming.item),
            upcoming.item.prescription.type === 'weighted'
              ? text.load(exercise, upcoming.item.prescription.weight)
              : null,
          ]
            .filter(Boolean)
            .join(' · ');

        return (
          <ExerciseCard
            key={item.key}
            exercise={exercise}
            item={item}
            session={session}
            index={index + 1}
            complete={complete}
            alternate={
              mate !== undefined && mateExercise
                ? t('session.card.alternate', {
                    letter: index < mate ? 'A1' : 'A2',
                    name: text.name(mateExercise),
                  })
                : undefined
            }
            details={
              <Disclosure
                summary={t('progress.sessionDetails', {
                  weeks: t('units.weeks', { count: weeks }),
                })}
              >
                <ProgressDetails
                  exercise={exercise}
                  sessions={sessions}
                  currentSessionId={session.id}
                />
              </Disclosure>
            }
            swap={
              <RandomSwapButton
                options={randomSwap.optionCount(item)}
                onClick={() => randomSwap.swap(item)}
              />
            }
            notice={
              undo &&
              replaced && (
                <Banner
                  role="status"
                  tone="info"
                  actions={
                    <button type="button" className={styles.undo} onClick={randomSwap.undo}>
                      {t('common.undo')}
                    </button>
                  }
                >
                  {t('session.swap.done', {
                    from: t('common.quote', { text: text.name(replaced) }),
                    session: t('common.quote', { text: labels.name(session) }),
                  })}
                </Banner>
              )
            }
          >
            {upcoming && item.prescription.edited && (
              <Muted small>
                {t('session.nextTime', {
                  date: format.date(upcoming.session.date),
                  dose: upcomingDose,
                })}
              </Muted>
            )}
          </ExerciseCard>
        );
      })}

      {running ? (
        <>
          <Button variant="primary" block onClick={() => setFinished(running.startedAt)}>
            {t('workout.finish')}
          </Button>
          <Button variant="ghost" block onClick={() => setDiscarding(true)}>
            {t('workout.cancel')}
          </Button>
        </>
      ) : (
        <Button
          variant={done ? 'default' : 'primary'}
          block
          aria-pressed={done}
          onClick={() => actions.toggleSessionDone(session.id)}
        >
          {t(done ? 'session.finish.marked' : 'session.finish.markDone')}
        </Button>
      )}
      {discarding && (
        <DiscardDialog
          onConfirm={() => {
            actions.discardWorkout(session.id);
            setDiscarding(false);
          }}
          onClose={() => setDiscarding(false)}
        />
      )}
      {sharing && <ShareSheet {...sharing} onClose={() => setSharing(null)} />}
    </Page>
  );
}

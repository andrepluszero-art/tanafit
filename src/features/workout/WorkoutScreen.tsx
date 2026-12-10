import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, ButtonLink } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Muted } from '@/components/Layout';
import {
  buildWarmUp,
  type IsoDate,
  type LastSet,
  type LoadedSession,
  mateIndex,
  nextSetTarget,
  restBeforeMate,
  warmUpSeconds,
} from '@/engine';
import { ExercisePhoto } from '@/features/exercise/ExercisePhoto';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { PartnerOpenChoice } from '@/features/pair/PartnerOpenChoice';
import { clock } from '@/features/pair/turns';
import { usePartnerOpen } from '@/features/person/useCouple';
import { useSessionLabels } from '@/features/plan/useSessionLabels';
import { DiscardDialog } from '@/features/session/DiscardDialog';
import { SessionNotices } from '@/features/session/SessionNotices';
import { useRestTimer } from '@/features/session/useRestTimer';
import { cx } from '@/lib/cx';
import { getKeepAlive, useKeepAlive } from '@/lib/keepAlive';
import { navigate, routeHref } from '@/lib/router';
import { useWakeLock } from '@/lib/useWakeLock';
import { vibrate } from '@/lib/vibrate';
import { useWorkoutTheme, useWorkoutThemeSetting } from '@/lib/workoutTheme';
import { actions, CATALOG, plannedTarget, type SetLogs, useAppStore, usePlan } from '@/store';

import { cueFor } from './cueFor';
import { FinishView } from './FinishView';
import { GuidedSteps } from './GuidedSteps';
import { RestView } from './RestView';
import { Hold, SetInput } from './SetInput';
import { easierVariant, logsOf, neverStarted } from './shared';
import { StartInfo } from './StartInfo';
import { type Say, useVoice } from './useVoice';
import styles from './Workout.module.css';

/** A started workout can be resumed within this many hours; later it is saved or discarded (approved plan v2, Task 1.7). */
export const RESUME_HOURS = 12;
/** Largest value of a set, whatever the plan says: the same cap as `logSet`. stima (spec v2 §7.1) */
export const MAX_SET = 60;
/** How many encouragement variants there are in the texts. stima (spec v2 §7.3) */
export const CHEERS = 4;
/** Least seconds between two different exercises, even with no rest: time to change equipment. stima */
export const CHANGE_SECONDS = 10;

type Position = { ex: number; set: number };
/** What the end of the workout needs: when it started, the set to correct and the skipped exercises. */
export type Finish = {
  startedAt: number;
  minutes?: number;
  last?: { exerciseId: string; set: number };
  skipped?: readonly string[];
};
type Phase =
  | 'warmup'
  | 'moves'
  | 'light'
  | 'resume'
  | 'stale'
  | 'partner'
  | 'busy'
  | 'work'
  | 'rest'
  | 'failed';

/**
 * The sets in the order they are done: an exercise at a time, and for two exercises done in
 * alternation (same `group`) one set of each in turn: A1, A2, A1, A2...; the one with more sets
 * goes on alone.
 */
function turnOrder(session: LoadedSession): Position[] {
  const order: Position[] = [];
  const done = new Set<number>();
  session.items.forEach((item, ex) => {
    if (done.has(ex)) return;
    const mate = mateIndex(session.items, ex);
    const other = mate === undefined ? undefined : session.items[mate];
    if (mate === undefined || !other || mate < ex) {
      for (let set = 0; set < item.sets; set++) order.push({ ex, set });
      return;
    }
    done.add(mate);
    for (let set = 0; set < Math.max(item.sets, other.sets); set++) {
      if (set < item.sets) order.push({ ex, set });
      if (set < other.sets) order.push({ ex: mate, set });
    }
  });
  return order;
}

/**
 * The first set not logged yet from `from` on (after it when `after`), wrapping around and leaving
 * the skipped exercises out; null when none is open.
 */
function nextOpen(
  session: LoadedSession,
  logs: SetLogs,
  from?: Position,
  skipped: readonly string[] = [],
  after = false,
): Position | null {
  const order = turnOrder(session);
  const at = from ? order.findIndex((p) => p.ex === from.ex && p.set === from.set) : -1;
  const start = at === -1 ? 0 : at + (after ? 1 : 0);
  return (
    [...order.slice(start), ...order.slice(0, start)].find((p) => {
      const item = session.items[p.ex];
      return (
        !!item &&
        !skipped.includes(item.exerciseId) &&
        logsOf(logs, session.id, item)[p.set] === null
      );
    }) ?? null
  );
}

/** Where the user lands on an exercise: its first open set, or its last when all are logged. */
function enter(session: LoadedSession, logs: SetLogs, ex: number): Position {
  const item = session.items[ex];
  if (!item) return { ex: 0, set: 0 };
  const open = logsOf(logs, session.id, item).findIndex((done) => done === null);
  return { ex, set: open === -1 ? item.sets - 1 : open };
}

export function WorkoutScreen({ sessionId }: { sessionId: IsoDate }) {
  const { plan } = usePlan();
  // Dark during the whole workout, end included, if the user chose so.
  useWorkoutTheme();
  const session = plan.sessions.find((candidate) => candidate.id === sessionId);
  const done = useAppStore((store) => !!store.state.done[sessionId]);
  const active = useAppStore((store) => store.state.active);
  // The end of the workout stays on screen after it is saved, when `active` is already gone.
  const [finish, setFinish] = useState<Finish | null>(null);

  // A session can disappear when the schedule changes; one already done has nothing left to guide.
  const away = !finish && (!session || (done && !active));
  useEffect(() => {
    if (away)
      navigate(session ? { name: 'session', sessionId } : { name: 'plan' }, { replace: true });
  }, [away, session, sessionId]);

  if (!session || away) return null;
  return finish ? (
    <FinishView session={session} {...finish} />
  ) : (
    <Workout session={session} onFinish={setFinish} />
  );
}

function Workout({
  session,
  onFinish,
}: {
  session: LoadedSession;
  onFinish: (finish: Finish) => void;
}) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const labels = useSessionLabels();
  const rest = useRestTimer();
  const state = useAppStore((store) => store.state);
  const { equipment, active } = state;
  // Minors cannot skip the warm-up (spec v2 §7.5).
  const minor = state.profile.age !== null && state.profile.age < 18;
  const warmUp = useMemo(
    () => buildWarmUp(session, CATALOG, state.schedule.minutes),
    [session, state.schedule.minutes],
  );
  const setLogs = useAppStore((store) => store.setLogs);
  useWakeLock(true);
  const voice = useVoice();
  const [workoutTheme, setWorkoutTheme] = useWorkoutThemeSetting();
  // Encouragements: one every second logged set, in turn. stima (spec v2 §7.3)
  const logged = useRef(0);
  const [cheer, setCheer] = useState<string | null>(null);

  const partnerOpen = usePartnerOpen(session.id);
  const [phase, setPhase] = useState<Phase>(() => {
    // The partner left a couple workout open on this session: going on alone asks what to do with it.
    if (!active) return partnerOpen ? 'partner' : 'warmup';
    if (!(active.kind === 'strength' && active.sessionId === session.id)) return 'busy';
    return Date.now() - active.startedAt < RESUME_HOURS * 3_600_000 ? 'resume' : 'stale';
  });
  // Experimental, off unless the user turned it on in the settings.
  useKeepAlive(
    getKeepAlive() && (phase === 'work' || phase === 'rest' || phase === 'failed'),
    t('workout.keepAlive.mediaTitle'),
  );
  const [pos, setPos] = useState<Position>(() => nextOpen(session, setLogs) ?? { ex: 0, set: 0 });
  // The set just logged: where "correct the last set" goes back to, and where the workout goes next.
  const [last, setLast] = useState<{
    pos: Position;
    upcoming: Position;
    after: string;
    rest: number;
  } | null>(null);
  // Exercises skipped in this workout: out of the order of sets and of the end, nothing logged for them.
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  // When each exercise last ended and its planned rest: the rest is measured on the clock.
  const ends = useRef<Record<string, LastSet>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  // When the warm-up began: the start of the workout once the first set comes.
  const warmStart = useRef<number | null>(null);

  const discardDialog = (
    <DiscardDialog
      onConfirm={() => {
        actions.discardWorkout(session.id);
        navigate({ name: 'plan' });
      }}
      onClose={() => setDiscarding(false)}
    />
  );

  const item = session.items[pos.ex];
  const exercise = item && CATALOG.byId.get(item.exerciseId);
  // What was planned, without the effect of the sets already logged: derived only when the data change.
  const plannedNow = useMemo(
    () => (item ? plannedTarget(state, session.id, item.exerciseId) : undefined),
    [state, session.id, item],
  );

  // When the rest is over, the work screen already points at the next set or exercise.
  const restOver = phase === 'rest' && rest.state !== null && rest.state.remaining <= 0;
  useEffect(() => {
    if (!restOver) return;
    vibrate('rest');
    rest.stop();
  }, [restOver, rest]);

  if (phase === 'partner') {
    return <PartnerOpenChoice sessionId={session.id} onResolved={() => setPhase('warmup')} />;
  }

  if (phase === 'busy') {
    return (
      <div className={styles.screen}>
        <Muted>{t('workout.busy')}</Muted>
        <ButtonLink
          variant="primary"
          block
          href={routeHref(
            active?.kind === 'strength' && active.sessionId
              ? { name: 'allenamento', sessionId: active.sessionId }
              : { name: 'cardio' },
          )}
        >
          {t('workout.resume')}
        </ButtonLink>
        <ButtonLink block href={routeHref({ name: 'plan' })}>
          {t('workout.run.exit')}
        </ButtonLink>
      </div>
    );
  }

  // The workout is saved as started only when the first set comes: leaving during the warm-up (a
  // reload, the back button) brings the warm-up back, so a minor cannot get past it that way. The
  // clock still counts from the start of the warm-up.
  const toWork = () => {
    actions.startWorkout(
      { kind: 'strength', sessionId: session.id },
      warmStart.current ?? Date.now(),
    );
    setPhase('work');
  };

  if (phase === 'warmup') {
    const warmMinutes = Math.ceil(warmUpSeconds(session, CATALOG) / 60);
    const begin = (next: Phase) => {
      if (next === 'work') {
        toWork();
        return;
      }
      warmStart.current = Date.now();
      setPhase(next);
    };
    return (
      <div className={styles.screen}>
        <h1 className={styles.name}>{labels.name(session)}</h1>
        <p className={styles.dose}>{t('workout.warmup.intro')}</p>
        <p className={styles.secondary}>{t('workout.run.screenOn')}</p>
        {session.items.some((i) => i.group !== undefined) && (
          <p className={styles.secondary}>{t('workout.run.alternateExplain')}</p>
        )}
        <SessionNotices session={session} />
        <StartInfo session={session} minutes={state.schedule.minutes} equipment={state.equipment} />
        <div className={styles.grow} />
        <Button
          variant="ghost"
          aria-pressed={workoutTheme === 'dark'}
          onClick={() => setWorkoutTheme(workoutTheme === 'dark' ? 'app' : 'dark')}
        >
          {t(workoutTheme === 'dark' ? 'workout.theme.on' : 'workout.theme.off')}
        </Button>
        <Button
          variant="primary"
          className={cx(styles.main, styles.mainLong)}
          onClick={() => begin(warmUp.moves.length > 0 ? 'moves' : 'light')}
        >
          {t('workout.warmup.start', { minutes: warmMinutes })}
        </Button>
        {!minor && <Button onClick={() => begin('work')}>{t('workout.warmup.skip')}</Button>}
        <Button variant="ghost" onClick={() => navigate({ name: 'plan' })}>
          {t('workout.run.exit')}
        </Button>
      </div>
    );
  }

  if (phase === 'moves') {
    return (
      <GuidedSteps
        steps={warmUp.moves}
        onDone={() => (warmUp.lightSet ? setPhase('light') : toWork())}
        onSkip={minor ? undefined : toWork}
        locked={minor}
        skipLabel={t('workout.warmup.skip')}
      />
    );
  }

  if (phase === 'light') {
    const light = warmUp.lightSet;
    const lightExercise = light && CATALOG.byId.get(light.exerciseId);
    if (!light || !lightExercise) return null; // not reachable: the light set is of a session exercise
    const amount =
      light.seconds !== undefined
        ? t('units.seconds', { value: light.seconds })
        : t('units.reps', { count: light.reps ?? 0 });
    const dose =
      light.weight !== undefined
        ? t('workout.warmup.withLoad', {
            dose: amount,
            load: text.load(lightExercise, light.weight),
          })
        : amount;
    return (
      <div className={styles.screen}>
        <Announce
          say={voice.say}
          text={[t('workout.warmup.lightTitle'), text.name(lightExercise), dose].join('. ')}
        />
        <p className={styles.setLabel}>{t('workout.warmup.lightTitle')}</p>
        <h1 className={styles.name}>{text.name(lightExercise)}</h1>
        <ExercisePhoto exercise={lightExercise} large className={styles.photo} />
        <p className={styles.dose}>{dose}</p>
        <p className={styles.secondary}>{t('workout.warmup.lightBody')}</p>
        <LightSetDone
          minor={minor}
          seconds={light.seconds}
          say={voice.say}
          onDone={toWork}
          label={t('workout.warmup.lightDone')}
        />
      </div>
    );
  }

  if (phase === 'resume' || phase === 'stale') {
    const stale = phase === 'stale';
    const where = exercise && item ? { name: text.name(exercise), total: item.sets } : null;
    // The workout was left open in couple: the way back to the couple screen is offered too.
    const couple = partnerOpen && (
      <Button onClick={() => navigate({ name: 'coppia', sessionId: session.id })}>
        {t('pair.leave.resume')}
      </Button>
    );
    return (
      <div className={styles.screen}>
        <h1 className={styles.name}>
          {t(stale ? 'workout.run.staleTitle' : 'workout.run.resumeTitle')}
        </h1>
        <p className={styles.dose}>
          {stale
            ? t('workout.run.staleBody')
            : where && t('workout.run.resumeBody', { ...where, n: pos.set + 1 })}
        </p>
        <div className={styles.grow} />
        {stale ? (
          <>
            <Button
              variant="primary"
              className={styles.main}
              onClick={() => {
                // How long a workout stayed open overnight means nothing: use the planned length.
                if (active)
                  onFinish({
                    startedAt: active.startedAt,
                    minutes: session.minutes,
                    skipped: neverStarted(session, setLogs),
                  });
              }}
            >
              {t('workout.run.saveAsIs')}
            </Button>
            {couple}
            <Button variant="danger" onClick={() => setDiscarding(true)}>
              {t('workout.run.discard')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" className={styles.main} onClick={() => setPhase('work')}>
              {t('workout.run.resume')}
            </Button>
            {couple}
            <Button variant="ghost" onClick={() => navigate({ name: 'plan' })}>
              {t('workout.run.exit')}
            </Button>
          </>
        )}
        {discarding && discardDialog}
      </div>
    );
  }

  if (!item || !exercise) return null;

  const p = item.prescription;
  const timed = p.type === 'timed';
  const planned = plannedNow ?? (timed ? p.seconds : p.reps);
  const max = Math.min(MAX_SET, 2 * planned);
  const logs = logsOf(setLogs, session.id, item);
  const adjustment = nextSetTarget(planned, logs, timed);
  // After a failed set the plan still aims at the planned number; the proposal has its own screen.
  const target = adjustment && adjustment.nextTarget > 0 ? adjustment.nextTarget : planned;
  const loggedHere = logs[pos.set] ?? null;
  const dose = text.setDose(exercise, {
    prescription: timed ? { ...p, seconds: target } : { ...p, reps: target },
  });

  /** What follows the set at `from`: the next set, the next exercise or the end. */
  const afterText = (from: Position, logsNow: SetLogs): string => {
    const upcoming = nextOpen(session, logsNow, from, skipped, true);
    const next = upcoming && session.items[upcoming.ex];
    const nextExercise = next && CATALOG.byId.get(next.exerciseId);
    // Wrapping around to the set on screen means nothing else is left.
    const itself = upcoming?.ex === from.ex && upcoming.set === from.set;
    if (!upcoming || !next || !nextExercise || itself) return t('workout.run.afterEnd');
    if (upcoming.ex === from.ex)
      return t('workout.run.afterSet', { n: upcoming.set + 1, total: next.sets });
    // Alternating sets: the other exercise of the pair comes up, with its set number.
    return upcoming.ex === mateIndex(session.items, from.ex)
      ? t('workout.run.afterAlternate', {
          name: text.name(nextExercise),
          n: upcoming.set + 1,
          total: next.sets,
        })
      : t('workout.run.afterExercise', { name: text.name(nextExercise) });
  };

  const mate = mateIndex(session.items, pos.ex);
  const mateItem = mate === undefined ? undefined : session.items[mate];
  const mateExercise = mateItem && CATALOG.byId.get(mateItem.exerciseId);

  /**
   * Rest before the set that comes next, measured on the clock and not on estimates: inside a pair
   * the other exercise waits for its own planned rest since its last set (at least the short switch
   * going to the second one); otherwise the normal rest of this exercise.
   */
  const restBefore = (upcoming: Position, now: number): number => {
    const up = session.items[upcoming.ex];
    if (mate === undefined || upcoming.ex !== mate || !up) return item.rest;
    return restBeforeMate(pos.ex < mate ? 0 : 1, ends.current[up.exerciseId], now);
  };

  const log = (value: number) => {
    // Logging a set of a skipped exercise brings it back.
    const still = skipped.filter((id) => id !== item.exerciseId);
    if (still.length !== skipped.length) setSkipped(still);
    actions.logSet(session.id, item.exerciseId, pos.set, value, still);
    const endedAt = clock();
    const logsNow = useAppStore.getState().setLogs;
    const upcoming = nextOpen(session, logsNow, pos, still, true);
    if (!upcoming) {
      // Every set is logged: the workout ends here, saved and with what changes next time.
      rest.stop();
      if (active)
        onFinish({
          startedAt: active.startedAt,
          last: { exerciseId: item.exerciseId, set: pos.set },
          skipped: still,
        });
      return;
    }
    const after = afterText(pos, logsNow);
    const restFor = restBefore(upcoming, endedAt);
    // Another exercise, another equipment: never less than the time to change it (the skip button stays).
    const restTime = upcoming.ex === pos.ex ? restFor : Math.max(restFor, CHANGE_SECONDS);
    ends.current[item.exerciseId] = { at: endedAt, rest: item.rest };
    setLast({ pos, upcoming, after, rest: restTime });
    // What the next set will be: lowered when the last set of that exercise fell far short.
    const up = session.items[upcoming.ex];
    const upTimed = up?.prescription.type === 'timed';
    const upPlanned =
      up &&
      (plannedTarget(state, session.id, up.exerciseId) ??
        (up.prescription.type === 'timed' ? up.prescription.seconds : up.prescription.reps));
    const next =
      up && upPlanned !== undefined
        ? nextSetTarget(upPlanned, logsOf(logsNow, session.id, up), upTimed)
        : undefined;
    setNotice(
      next?.reason === 'lowered' && upPlanned !== undefined
        ? t(upTimed ? 'workout.run.loweredSeconds' : 'workout.run.lowered', {
            next: next.nextTarget,
            planned: upPlanned,
          })
        : null,
    );
    if (value === 0) {
      setPhase('failed');
      return;
    }
    logged.current += 1;
    setCheer(
      logged.current % 2 === 0
        ? t(`workout.speak.cheer${((logged.current / 2) % CHEERS) + 1}`)
        : null,
    );
    setPos(upcoming);
    if (restTime > 0) {
      rest.start(restTime, { title: '', detail: after });
      setPhase('rest');
    } else {
      rest.stop();
      setPhase('work');
    }
  };

  const go = (ex: number) => {
    voice.stop();
    rest.stop();
    setNotice(null);
    setPos(enter(session, setLogs, ex));
    setPhase('work');
  };

  const easier = easierVariant(exercise, equipment);
  const progress = t('workout.run.exercise', { n: pos.ex + 1, total: session.items.length });

  return (
    <div className={styles.screen}>
      <div className={styles.bar}>
        <Button size="sm" onClick={() => setLeaving(true)}>
          {t('workout.run.exit')}
        </Button>
        <Button
          size="sm"
          disabled={!voice.available}
          aria-pressed={voice.enabled}
          onClick={voice.toggle}
        >
          {t(voice.enabled ? 'workout.voice.on' : 'workout.voice.off')}
        </Button>
        <span>{progress}</span>
      </div>

      {phase === 'rest' && rest.state && !restOver ? (
        <RestView
          remaining={rest.state.remaining}
          notice={notice}
          after={rest.state.target.detail}
          onAdjust={rest.adjust}
          onSkip={() => {
            voice.stop();
            rest.stop();
            setPhase('work');
          }}
          say={voice.say}
          cheer={cheer}
          spokenNext={mate === undefined ? undefined : rest.state.target.detail}
          photo={<ExercisePhoto exercise={exercise} large className={styles.photo} />}
          onFix={() => {
            if (!last) return;
            voice.stop();
            rest.stop();
            setPos(last.pos);
            setNotice(null);
            setPhase('work');
          }}
        />
      ) : phase === 'failed' && last ? (
        <>
          <h1 className={styles.name}>{t('workout.run.failedTitle')}</h1>
          <p className={styles.dose}>{t('workout.run.failedBody')}</p>
          <div className={styles.grow} />
          <div className={styles.actions}>
            {easier && (
              <Button
                variant="primary"
                onClick={() => {
                  actions.swapToEasier(session.id, item.exerciseId, easier.id);
                  setNotice(null);
                  setPos({ ex: pos.ex, set: 0 });
                  setPhase('work');
                }}
              >
                {t('workout.run.easier', { name: text.name(easier) })}
              </Button>
            )}
            <Button
              onClick={() => {
                // Nothing is kept for a skipped exercise: the failed set is taken back too.
                const leave = [...skipped, item.exerciseId];
                setSkipped(leave);
                actions.logSet(session.id, item.exerciseId, last.pos.set, null, leave);
                const logsNow = useAppStore.getState().setLogs;
                const elsewhere = nextOpen(session, logsNow, pos, leave, true);
                setNotice(null);
                if (elsewhere) {
                  setPos(elsewhere);
                  setPhase('work');
                  return;
                }
                // Nothing is left to do: with some sets logged the workout is saved, otherwise dropped.
                rest.stop();
                const any = session.items.some((other) =>
                  logsOf(logsNow, session.id, other).some((done) => done !== null),
                );
                if (!any || !active) {
                  actions.cancelWorkout();
                  navigate({ name: 'plan' });
                  return;
                }
                actions.completeSession(session.id, leave);
                onFinish({ startedAt: active.startedAt, skipped: leave });
              }}
            >
              {t('workout.run.skip')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setPos(last.upcoming);
                if (last.rest > 0) {
                  rest.start(last.rest, { title: '', detail: last.after });
                  setPhase('rest');
                } else setPhase('work');
              }}
            >
              {t('workout.run.carryOn')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Announce
            key={`say:${pos.ex}:${pos.set}:${item.exerciseId}`}
            say={voice.say}
            text={[
              t('workout.speak.set', {
                name: text.name(exercise),
                n: pos.set + 1,
                total: item.sets,
              }),
              t(timed ? 'workout.speak.seconds' : 'workout.speak.reps', { count: target }),
              pos.set === 0 ? cueFor(item.exerciseId, voice.locale) : undefined,
            ]
              .filter(Boolean)
              .join(' ')}
          />
          <h1 className={styles.name}>{text.name(exercise)}</h1>
          <ExercisePhoto exercise={exercise} large className={styles.photo} />
          <p className={styles.setLabel}>
            {t('workout.run.set', { n: pos.set + 1, total: item.sets })}
          </p>
          {mate !== undefined && mateExercise && (
            <p className={styles.secondary}>
              {t('workout.run.alternate', {
                letter: pos.ex < mate ? 'A1' : 'A2',
                first: text.name(pos.ex < mate ? exercise : mateExercise),
                second: text.name(pos.ex < mate ? mateExercise : exercise),
              })}
            </p>
          )}
          <p className={styles.dose}>{dose}</p>
          <p className={styles.secondary}>{afterText(pos, setLogs)}</p>
          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
          <SetInput
            key={`input:${pos.ex}:${pos.set}:${item.exerciseId}`}
            target={target}
            max={max}
            timed={timed}
            countdown={loggedHere === null}
            say={voice.say}
            onConfirm={log}
          />
        </>
      )}

      <nav className={styles.nav} aria-label={progress}>
        <Button disabled={pos.ex === 0} onClick={() => go(pos.ex - 1)}>
          {t('workout.run.prev')}
        </Button>
        <Button disabled={pos.ex >= session.items.length - 1} onClick={() => go(pos.ex + 1)}>
          {t('workout.run.next')}
        </Button>
      </nav>

      {leaving && (
        <Dialog title={t('workout.run.exitTitle')} onClose={() => setLeaving(false)}>
          <div className={styles.screen}>
            <p className={styles.dose}>{t('workout.run.exitBody')}</p>
            <Button variant="primary" className={styles.main} onClick={() => setLeaving(false)}>
              {t('workout.run.exitStay')}
            </Button>
            <Button onClick={() => navigate({ name: 'plan' })}>{t('workout.run.exit')}</Button>
            <Button variant="danger" onClick={() => setDiscarding(true)}>
              {t('workout.run.discardFromExit')}
            </Button>
          </div>
        </Dialog>
      )}
      {discarding && discardDialog}
    </div>
  );
}

/** Says the exercise and set when it appears on screen; the key makes it say it again for the next one. */
export function Announce({ text, say }: { text: string; say: Say }) {
  const first = useRef(text);
  // After what is being said (a "Done", the rest), never cutting it: leaving the screen by hand stops the voice first.
  useEffect(() => say(first.current, { queue: true }), [say]);
  return null;
}

/** Seconds a minor waits before the light set can be marked done: enough to actually do it. stima */
const LIGHT_SET_SECONDS = 20;

/**
 * "Done" for the light set. A timed one has its countdown first; for a minor the button unlocks
 * only after the set could have been done: when the countdown ends, or after a fixed wait.
 */
export function LightSetDone({
  minor,
  seconds,
  say,
  onDone,
  label,
}: {
  minor: boolean;
  seconds?: number;
  say: Say;
  onDone: () => void;
  label: string;
}) {
  const { t } = useTranslation();
  const timed = seconds !== undefined;
  const [held, setHeld] = useState(false);
  const [ready, setReady] = useState(!minor);
  const finishHold = useCallback(() => {
    setHeld(true);
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready || timed) return;
    const timer = setTimeout(() => setReady(true), LIGHT_SET_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [ready, timed]);
  return (
    <>
      {timed && !held ? (
        <Hold seconds={seconds} onDone={finishHold} unit={t('workout.run.unitSeconds')} say={say} />
      ) : (
        <div className={styles.grow} />
      )}
      <Button variant="primary" className={styles.main} disabled={!ready} onClick={onDone}>
        {label}
      </Button>
    </>
  );
}

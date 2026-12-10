import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, ButtonLink } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Muted } from '@/components/Layout';
import {
  buildWarmUp,
  type LoadedSession,
  mergeSessions,
  nextSetTarget,
  restBeforeMate,
  warmUpSeconds,
} from '@/engine';
import { ExercisePhoto } from '@/features/exercise/ExercisePhoto';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { PersonBadge, PersonBand } from '@/features/person/PersonBadge';
import { partnerStatus } from '@/features/person/status';
import { type PersonLabel, usePeople } from '@/features/person/usePerson';
import { useSessionLabels } from '@/features/plan/useSessionLabels';
import { DiscardDialog } from '@/features/session/DiscardDialog';
import { SessionNotices } from '@/features/session/SessionNotices';
import { useRestTimer } from '@/features/session/useRestTimer';
import { cueFor } from '@/features/workout/cueFor';
import { GuidedSteps } from '@/features/workout/GuidedSteps';
import { RestView } from '@/features/workout/RestView';
import { SetInput } from '@/features/workout/SetInput';
import { easierVariant, logsOf, neverStarted } from '@/features/workout/shared';
import { StartInfo } from '@/features/workout/StartInfo';
import { useVoice } from '@/features/workout/useVoice';
import styles from '@/features/workout/Workout.module.css';
import {
  Announce,
  CHANGE_SECONDS,
  CHEERS,
  LightSetDone,
  MAX_SET,
  RESUME_HOURS,
} from '@/features/workout/WorkoutScreen';
import { cx } from '@/lib/cx';
import { getKeepAlive, useKeepAlive } from '@/lib/keepAlive';
import { navigate, routeHref } from '@/lib/router';
import { useWakeLock } from '@/lib/useWakeLock';
import { vibrate } from '@/lib/vibrate';
import { useWorkoutTheme, useWorkoutThemeSetting } from '@/lib/workoutTheme';
import {
  actionsFor,
  CATALOG,
  derivePlan,
  type Person,
  plannedTarget,
  type SetLogs,
  useAppStore,
  usePlan,
  usePlanFor,
} from '@/store';

import { elapsedMinutes } from './elapsedMinutes';
import { PairFinishView } from './PairFinishView';
import {
  clock,
  enterSlot,
  indexOfPos,
  type LastSet,
  mateSlot,
  nextOpenTurn,
  type PairLogs,
  type PairSkipped,
  pairSlots,
  PEOPLE,
  restLeft,
  type Turn,
  type TurnPos,
  turnsOf,
} from './turns';

/** What the end of the pair workout needs. */
export type PairFinish = {
  startedAt: number;
  minutes?: number;
  /** The set logged last, which can still be corrected from the end screen. */
  last?: { person: Person; exerciseId: string; set: number };
  skipped: PairSkipped;
};

type Phase =
  | 'warmup'
  | 'moves'
  | 'light'
  | 'resume'
  | 'stale'
  | 'orphan'
  | 'busy'
  | 'work'
  | 'rest'
  | 'failed';

const NO_LOGS: SetLogs = {};
const NOT_SKIPPED: PairSkipped = { me: [], p2: [] };

/** The workout done together (route `#/coppia/<sessionId>`): turns, set by set. */
export function PairWorkoutScreen({ sessionId }: { sessionId: string }) {
  const id = sessionId;
  const mine = usePlan().plan.sessions.find((candidate) => candidate.id === id);
  const theirs = usePlanFor('p2').plan.sessions.find((candidate) => candidate.id === id);
  // Only an active partner who finished the first launch trains in couple.
  const ready = useAppStore(
    (store) =>
      !!store.partner &&
      !!store.state.partner?.active &&
      partnerStatus(store.partner.state) === 'ready',
  );
  const done = useAppStore((store) => !!store.state.done[id]);
  const active = useAppStore((store) => store.state.active);
  useWorkoutTheme();
  const [finish, setFinish] = useState<PairFinish | null>(null);

  const away = !finish && (!ready || !mine || !theirs || (done && !active));
  useEffect(() => {
    if (away)
      navigate(mine ? { name: 'session', sessionId: id } : { name: 'plan' }, { replace: true });
  }, [away, mine, id]);

  if (!mine || !theirs || away) return null;
  return finish ? (
    <PairFinishView session={mine} partnerSession={theirs} {...finish} />
  ) : (
    <PairWorkout session={mine} partnerSession={theirs} onFinish={setFinish} />
  );
}

function PairWorkout({
  session,
  partnerSession,
  onFinish,
}: {
  session: LoadedSession;
  partnerSession: LoadedSession;
  onFinish: (finish: PairFinish) => void;
}) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const labels = useSessionLabels();
  const rest = useRestTimer();
  const people = usePeople();
  const state = useAppStore((store) => store.state);
  const partnerState = useAppStore((store) => store.partner?.state ?? store.state);
  const meLogs = useAppStore((store) => store.setLogs);
  const p2Logs = useAppStore((store) => store.partner?.setLogs ?? NO_LOGS);
  const logs: PairLogs = useMemo(() => ({ me: meLogs, p2: p2Logs }), [meLogs, p2Logs]);
  const states = { me: state, p2: partnerState };
  const label = (person: Person): PersonLabel => (person === 'p2' ? people.p2 : null) ?? people.me;
  const { equipment, active } = state;
  const partnerActive = partnerState.active;
  // A minor cannot skip the warm-up (spec v2 §7.5): if either of the two is one, nobody can.
  const isMinor = (age: number | null) => age !== null && age < 18;
  const minor = isMinor(state.profile.age) || isMinor(partnerState.profile.age);

  // The moves cover the patterns of both sessions; the light set is still each person's own.
  const warmUp = useMemo(
    () => buildWarmUp(mergeSessions(session, partnerSession), CATALOG, state.schedule.minutes),
    [session, partnerSession, state.schedule.minutes],
  );
  const partnerWarmUp = useMemo(
    () => buildWarmUp(partnerSession, CATALOG, state.schedule.minutes),
    [partnerSession, state.schedule.minutes],
  );
  const goals = { me: state.profile.goal, p2: partnerState.profile.goal };
  const slots = useMemo(
    () => pairSlots(session, partnerSession, { me: goals.me, p2: goals.p2 }),
    [session, partnerSession, goals.me, goals.p2],
  );
  const turns = useMemo(() => turnsOf(slots), [slots]);

  useWakeLock(true);
  const voice = useVoice();
  const [workoutTheme, setWorkoutTheme] = useWorkoutThemeSetting();
  const logged = useRef(0);
  const [cheer, setCheer] = useState<string | null>(null);

  const [phase, setPhase] = useState<Phase>(() => {
    if (!active && !partnerActive) return 'warmup';
    const here = (a: typeof active) => a?.kind === 'strength' && a.sessionId === session.id;
    // Only the partner's workout is open (the owner finished alone, or the app was left): the
    // owner has nothing to resume, so it is theirs to save or discard.
    const old = (partnerActive?.startedAt ?? 0) < Date.now() - RESUME_HOURS * 3_600_000;
    if (!active && partnerActive?.kind === 'strength' && (here(partnerActive) || old))
      return 'orphan';
    if (!(here(active) && here(partnerActive))) return 'busy';
    return Date.now() - (active?.startedAt ?? 0) < RESUME_HOURS * 3_600_000 ? 'resume' : 'stale';
  });
  useKeepAlive(
    getKeepAlive() && (phase === 'work' || phase === 'rest' || phase === 'failed'),
    t('workout.keepAlive.mediaTitle'),
  );

  const [skipped, setSkipped] = useState<PairSkipped>(NOT_SKIPPED);
  const [pos, setPos] = useState<TurnPos>(() => {
    const first = nextOpenTurn(turns, session.id, logs, NOT_SKIPPED) ?? turns[0];
    return first
      ? { slot: first.slot, person: first.person, set: first.set }
      : { slot: 0, person: 'me', set: 0 };
  });
  // The set just logged: where "correct the last set" goes back to, and where the workout goes next.
  const [last, setLast] = useState<{ pos: TurnPos; upcoming: TurnPos; after: string } | null>(null);
  // When each person's last set ended and the rest planned after it: one's set is the other's rest.
  const lastSet = useRef<Partial<Record<Person, LastSet>>>({});
  // When each exercise of each person last ended, to measure the planned rest on the clock.
  const ends = useRef<Record<string, LastSet>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const warmStart = useRef<number | null>(null);

  const turn: Turn | undefined = turns[indexOfPos(turns, pos)];
  const item = turn?.item;
  const exercise = item && CATALOG.byId.get(item.exerciseId);
  const turnState = turn ? states[turn.person] : state;
  const plannedNow = useMemo(
    () => (item ? plannedTarget(turnState, session.id, item.exerciseId) : undefined),
    [turnState, session.id, item],
  );

  const restOver = phase === 'rest' && rest.state !== null && rest.state.remaining <= 0;
  useEffect(() => {
    if (!restOver) return;
    vibrate('rest');
    rest.stop();
  }, [restOver, rest]);

  const discardDialog = (
    <DiscardDialog
      onConfirm={() => {
        for (const person of PEOPLE) actionsFor(person).discardWorkout(session.id);
        navigate({ name: 'plan' });
      }}
      onClose={() => setDiscarding(false)}
    />
  );

  if (phase === 'orphan' && partnerActive?.sessionId) {
    const openId = partnerActive.sessionId;
    return (
      <div className={styles.screen}>
        <PersonBadge person={label('p2')} />
        <h1 className={styles.name}>{t('workout.run.staleTitle')}</h1>
        <p className={styles.dose}>{t('workout.run.staleBody')}</p>
        <div className={styles.grow} />
        <Button
          variant="primary"
          className={styles.main}
          onClick={() => {
            // The real time it lasted, never more than the planned length.
            const partnerAt = partnerActive.startedAt;
            // Exercises never started do not count as done.
            const theirs = useAppStore.getState().partner;
            const open =
              theirs && derivePlan(theirs.state).plan.sessions.find((s) => s.id === openId);
            if (theirs && open)
              actionsFor('p2').completeSession(openId, neverStarted(open, theirs.setLogs));
            const minutes = elapsedMinutes(partnerAt, Date.now(), (open ?? partnerSession).minutes);
            actionsFor('p2').finishWorkout({
              now: partnerAt + minutes * 60_000,
              rpe: null,
              minutes,
              ...(openId === session.id && { label: labels.name(partnerSession) }),
            });
            navigate({ name: 'plan' });
          }}
        >
          {t('workout.run.saveAsIs')}
        </Button>
        <Button variant="danger" onClick={() => setDiscarding(true)}>
          {t('workout.run.discard')}
        </Button>
        {discarding && (
          <DiscardDialog
            onConfirm={() => {
              actionsFor('p2').discardWorkout(openId);
              setDiscarding(false);
              setPhase('warmup');
            }}
            onClose={() => setDiscarding(false)}
          />
        )}
      </div>
    );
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
              : active
                ? { name: 'cardio' }
                : { name: 'plan' },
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

  // Both are saved as started only when the first set comes (as in the solo workout), with the clock
  // of the warm-up: leaving during the warm-up brings it back for everyone.
  const toWork = () => {
    const at = warmStart.current ?? Date.now();
    // Started in couple after all: "Oggi senza partner" is undone.
    if (partnerState.skipped[session.id]) actionsFor('p2').unskipSession(session.id);
    for (const person of PEOPLE)
      actionsFor(person).startWorkout({ kind: 'strength', sessionId: session.id }, at);
    setPhase('work');
  };

  if (phase === 'warmup') {
    const warmMinutes = Math.ceil(
      warmUpSeconds(mergeSessions(session, partnerSession), CATALOG) / 60,
    );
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
        <h1 className={styles.name}>{t('pair.workout.title')}</h1>
        <p className={styles.dose}>{labels.name(session)}</p>
        <p className={styles.secondary}>{t('workout.warmup.intro')}</p>
        {minor && <p className={styles.secondary}>{t('pair.run.warmupLocked')}</p>}
        <p className={styles.secondary}>{t('workout.run.screenOn')}</p>
        {slots.some((slot) => slot.group !== undefined) && (
          <p className={styles.secondary}>{t('workout.run.alternateExplain')}</p>
        )}
        <SessionNotices session={session} />
        {partnerSession.notices?.length ? (
          <>
            <PersonBadge person={label('p2')} />
            <SessionNotices session={partnerSession} />
          </>
        ) : null}
        <StartInfo
          session={session}
          minutes={state.schedule.minutes}
          equipment={state.equipment}
          partnerSession={partnerSession}
        />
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
    const doseOf = (set: NonNullable<typeof light>) => {
      const exerciseOf = CATALOG.byId.get(set.exerciseId);
      const amount =
        set.seconds !== undefined
          ? t('units.seconds', { value: set.seconds })
          : t('units.reps', { count: set.reps ?? 0 });
      return exerciseOf && set.weight !== undefined
        ? t('workout.warmup.withLoad', { dose: amount, load: text.load(exerciseOf, set.weight) })
        : amount;
    };
    const dose = doseOf(light);
    // The partner's light set, when it is not the same as the owner's (own variant and weight).
    const theirLight = partnerWarmUp.lightSet;
    const theirExercise = theirLight && CATALOG.byId.get(theirLight.exerciseId);
    const theirDose = theirLight && theirExercise ? doseOf(theirLight) : null;
    const differs =
      !!theirLight &&
      !!theirExercise &&
      (theirDose !== dose || theirLight.exerciseId !== light.exerciseId);
    return (
      <div className={styles.screen}>
        <Announce
          say={voice.say}
          text={[
            t('workout.warmup.lightTitle'),
            text.name(lightExercise),
            dose,
            differs && theirExercise
              ? `${people.p2?.name ?? ''}: ${text.name(theirExercise)}, ${theirDose}`
              : undefined,
          ]
            .filter(Boolean)
            .join('. ')}
        />
        <p className={styles.setLabel}>{t('workout.warmup.lightTitle')}</p>
        <h1 className={styles.name}>{text.name(lightExercise)}</h1>
        <ExercisePhoto exercise={lightExercise} large className={styles.photo} />
        <p className={styles.dose}>{dose}</p>
        {differs && theirExercise && (
          <>
            <PersonBadge person={label('p2')} />
            <p className={styles.dose}>
              {text.name(theirExercise)} · {theirDose}
            </p>
          </>
        )}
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
    const where =
      turn && exercise
        ? {
            who: label(turn.person).name,
            name: text.name(exercise),
            total: turn.item.sets,
            n: turn.set + 1,
          }
        : null;
    return (
      <div className={styles.screen}>
        <h1 className={styles.name}>
          {t(stale ? 'workout.run.staleTitle' : 'workout.run.resumeTitle')}
        </h1>
        <p className={styles.dose}>
          {stale ? t('workout.run.staleBody') : where && t('pair.run.resumeBody', where)}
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
                    skipped: {
                      me: neverStarted(session, logs.me),
                      p2: neverStarted(partnerSession, logs.p2),
                    },
                  });
              }}
            >
              {t('workout.run.saveAsIs')}
            </Button>
            <Button variant="danger" onClick={() => setDiscarding(true)}>
              {t('workout.run.discard')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" className={styles.main} onClick={() => setPhase('work')}>
              {t('workout.run.resume')}
            </Button>
            <Button variant="ghost" onClick={() => navigate({ name: 'plan' })}>
              {t('workout.run.exit')}
            </Button>
          </>
        )}
        {discarding && discardDialog}
      </div>
    );
  }

  if (!turn || !item || !exercise) return null;

  const person = turn.person;
  const who = label(person);
  const personActions = actionsFor(person);
  const p = item.prescription;
  const timed = p.type === 'timed';
  const planned = plannedNow ?? (timed ? p.seconds : p.reps);
  const max = Math.min(MAX_SET, 2 * planned);
  const itemLogs = logsOf(logs[person], session.id, item);
  const adjustment = nextSetTarget(planned, itemLogs, timed);
  // After a failed set the plan still aims at the planned number; the proposal has its own screen.
  const target = adjustment && adjustment.nextTarget > 0 ? adjustment.nextTarget : planned;
  const loggedHere = itemLogs[turn.set] ?? null;
  const dose = text.setDose(exercise, {
    prescription: timed ? { ...p, seconds: target } : { ...p, reps: target },
  });

  /** Who goes after the turn at `from`: the next set of either person, the next exercise or the end. */
  const afterText = (from: TurnPos, logsNow: PairLogs, skippedNow: PairSkipped): string => {
    const upcoming = nextOpenTurn(
      turns,
      session.id,
      logsNow,
      skippedNow,
      indexOfPos(turns, from) + 1,
    );
    const nextExercise = upcoming && CATALOG.byId.get(upcoming.item.exerciseId);
    const same =
      upcoming?.slot === from.slot && upcoming.person === from.person && upcoming.set === from.set;
    if (!upcoming || !nextExercise || same) return t('workout.run.afterEnd');
    const name = label(upcoming.person).name;
    return upcoming.slot === from.slot
      ? t('pair.run.afterSet', { who: name, n: upcoming.set + 1, total: upcoming.item.sets })
      : t('pair.run.afterExercise', { who: name, name: text.name(nextExercise) });
  };

  // Alternating sets: the person's own item of the other slot of the pair, when they have one.
  const mate = mateSlot(slots, turn.slot, person);
  const mateItem = mate === undefined ? undefined : slots[mate]?.items[person];
  const mateExercise = mateItem && CATALOG.byId.get(mateItem.exerciseId);

  /**
   * Rest after a set of this person, measured on the clock: inside a pair the other exercise waits
   * for its own planned rest since its last set (at least the short switch going to the second),
   * the normal rest when the other exercise has no sets left for them. The other person's set counts as rest on top of it.
   */
  const restAfter = (skippedNow: PairSkipped, logsAfter: PairLogs): number => {
    if (mate === undefined || !mateItem || !mateExercise) return item.rest;
    const otherLeft =
      !skippedNow[person].includes(mateItem.exerciseId) &&
      logsOf(logsAfter[person], session.id, mateItem).some((done) => done === null);
    if (!otherLeft) return item.rest;
    // Real time: the other exercise of the pair must have rested its planned time since its own last set.
    return restBeforeMate(
      turn.slot < mate ? 0 : 1,
      ends.current[`${person}:${mateItem.exerciseId}`],
      clock(),
    );
  };

  const logsNow = (): PairLogs => {
    const store = useAppStore.getState();
    return { me: store.setLogs, p2: store.partner?.setLogs ?? NO_LOGS };
  };

  /** Next turn: straight away, or after what is left of the rest of the person who goes now. */
  const proceed = (upcoming: TurnPos, after: string) => {
    setPos(upcoming);
    const left = restLeft(lastSet.current[upcoming.person], clock());
    // Another exercise, another equipment: never less than the time to change it.
    const seconds = upcoming.slot === pos.slot ? left : Math.max(left, CHANGE_SECONDS);
    if (seconds > 0) {
      rest.start(seconds, { title: '', detail: after });
      setPhase('rest');
    } else {
      rest.stop();
      setPhase('work');
    }
  };

  const log = (value: number) => {
    // Logging a set of a skipped exercise brings it back.
    const still = skipped[person].filter((id) => id !== item.exerciseId);
    const skippedNow =
      still.length !== skipped[person].length ? { ...skipped, [person]: still } : skipped;
    if (skippedNow !== skipped) setSkipped(skippedNow);
    personActions.logSet(session.id, item.exerciseId, turn.set, value, still);
    const logsAfter = logsNow();
    const endedAt = clock();
    lastSet.current[person] = { at: endedAt, rest: restAfter(skippedNow, logsAfter) };
    ends.current[`${person}:${item.exerciseId}`] = { at: endedAt, rest: item.rest };
    const next = nextOpenTurn(turns, session.id, logsAfter, skippedNow, indexOfPos(turns, pos) + 1);
    if (!next) {
      // Every set is logged: the workout ends here, saved and with what changes next time.
      rest.stop();
      if (active)
        onFinish({
          startedAt: active.startedAt,
          last: { person, exerciseId: item.exerciseId, set: turn.set },
          skipped: skippedNow,
        });
      return;
    }
    const upcoming: TurnPos = { slot: next.slot, person: next.person, set: next.set };
    const after = afterText(pos, logsAfter, skippedNow);
    setLast({ pos, upcoming, after });
    const lowered = nextSetTarget(planned, logsOf(logsAfter[person], session.id, item), timed);
    setNotice(
      next.person === person && next.slot === turn.slot && lowered?.reason === 'lowered'
        ? t(timed ? 'workout.run.loweredSeconds' : 'workout.run.lowered', {
            next: lowered.nextTarget,
            planned,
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
    proceed(upcoming, after);
  };

  const go = (slot: number) => {
    voice.stop();
    rest.stop();
    setNotice(null);
    const target = enterSlot(turns, slot, session.id, logs, skipped);
    if (target) setPos({ slot: target.slot, person: target.person, set: target.set });
    setPhase('work');
  };

  const easier = easierVariant(exercise, equipment);
  const progress = t('workout.run.exercise', { n: turn.slot + 1, total: slots.length });
  const band = <PersonBand person={who} prefix={t('pair.run.turnOf')} />;
  const nextUp = rest.state?.target.detail ?? '';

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
      {band}

      {phase === 'rest' && rest.state && !restOver ? (
        <RestView
          remaining={rest.state.remaining}
          notice={notice}
          after={nextUp}
          onAdjust={rest.adjust}
          onSkip={() => {
            voice.stop();
            rest.stop();
            setPhase('work');
          }}
          say={voice.say}
          cheer={cheer}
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
                  personActions.swapToEasier(session.id, item.exerciseId, easier.id);
                  setNotice(null);
                  setPos({ slot: turn.slot, person, set: 0 });
                  setPhase('work');
                }}
              >
                {t('workout.run.easier', { name: text.name(easier) })}
              </Button>
            )}
            <Button
              onClick={() => {
                // Nothing is kept for a skipped exercise: the failed set is taken back too.
                const leave: PairSkipped = {
                  ...skipped,
                  [person]: [...skipped[person], item.exerciseId],
                };
                setSkipped(leave);
                personActions.logSet(
                  session.id,
                  item.exerciseId,
                  last.pos.set,
                  null,
                  leave[person],
                );
                const now = logsNow();
                const elsewhere = nextOpenTurn(
                  turns,
                  session.id,
                  now,
                  leave,
                  indexOfPos(turns, pos) + 1,
                );
                setNotice(null);
                if (elsewhere) {
                  setPos({ slot: elsewhere.slot, person: elsewhere.person, set: elsewhere.set });
                  setPhase('work');
                  return;
                }
                // Nothing is left to do: with some sets logged the workout is saved, otherwise dropped.
                rest.stop();
                const any = (who: Person) =>
                  (who === 'p2' ? partnerSession : session).items.some((other) =>
                    logsOf(now[who], session.id, other).some((done) => done !== null),
                  );
                if (!(any('me') || any('p2')) || !active) {
                  for (const who of PEOPLE) actionsFor(who).cancelWorkout();
                  navigate({ name: 'plan' });
                  return;
                }
                for (const who of PEOPLE) {
                  const done = states[who].done[session.id];
                  if (any(who) && !done) actionsFor(who).completeSession(session.id, leave[who]);
                }
                onFinish({ startedAt: active.startedAt, skipped: leave });
              }}
            >
              {t('workout.run.skip')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                proceed(last.upcoming, last.after);
              }}
            >
              {t('workout.run.carryOn')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Announce
            key={`say:${turn.slot}:${person}:${turn.set}:${item.exerciseId}`}
            say={voice.say}
            text={[
              t('pair.speak.turn', { name: who.name, n: turn.set + 1, total: item.sets }),
              text.name(exercise),
              t(timed ? 'workout.speak.seconds' : 'workout.speak.reps', { count: target }),
              turn.set === 0 ? cueFor(item.exerciseId, voice.locale) : undefined,
            ]
              .filter(Boolean)
              .join(' ')}
          />
          <h1 className={styles.name}>{text.name(exercise)}</h1>
          <ExercisePhoto exercise={exercise} large className={styles.photo} />
          <p className={styles.setLabel}>
            {t('workout.run.set', { n: turn.set + 1, total: item.sets })}
          </p>
          {mate !== undefined && mateExercise && (
            <p className={styles.secondary}>
              {t('workout.run.alternate', {
                letter: turn.slot < mate ? 'A1' : 'A2',
                first: text.name(turn.slot < mate ? exercise : mateExercise),
                second: text.name(turn.slot < mate ? mateExercise : exercise),
              })}
            </p>
          )}
          <p className={styles.dose}>{dose}</p>
          <p className={styles.secondary}>{afterText(pos, logs, skipped)}</p>
          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
          <SetInput
            key={`input:${turn.slot}:${person}:${turn.set}:${item.exerciseId}`}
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
        <Button disabled={turn.slot === 0} onClick={() => go(turn.slot - 1)}>
          {t('workout.run.prev')}
        </Button>
        <Button disabled={turn.slot >= slots.length - 1} onClick={() => go(turn.slot + 1)}>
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

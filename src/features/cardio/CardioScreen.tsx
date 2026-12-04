import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button, IconLink } from '@/components/Button';
import { Disclosure } from '@/components/Disclosure';
import { Field, Input } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { Muted, Page, Stack } from '@/components/Layout';
import { NumberInput } from '@/components/NumberInput';
import { Segmented } from '@/components/Segmented';
import { Stopwatch } from '@/components/Stopwatch';
import { type CardioActivity, pace } from '@/engine';
import { DiscardDialog } from '@/features/session/DiscardDialog';
import { FinishDialog } from '@/features/session/FinishDialog';
import { ShareSheet } from '@/features/social/ShareSheet';
import { useFormat } from '@/i18n/useFormat';
import { routeHref } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import { useWakeLock } from '@/lib/useWakeLock';
import { type MessageKind, workoutContext } from '@/social/messages';
import { actions, useAppStore, type WorkoutLog } from '@/store';

import styles from './CardioScreen.module.css';

const ACTIVITIES: readonly CardioActivity[] = ['run', 'bike', 'treadmill'];

type Manual = { date: string; minutes: number | null; km: number | null; rpe: number | null };

export function CardioScreen() {
  const { t } = useTranslation();
  const format = useFormat();
  const today = useToday();
  const active = useAppStore((store) => store.state.active);
  const running = active?.kind === 'cardio' ? active : null;
  const [choice, setChoice] = useState<CardioActivity>('run');
  const [finishing, setFinishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [sharing, setSharing] = useState<{
    kind: MessageKind;
    context: Parameters<typeof ShareSheet>[0]['context'];
  } | null>(null);
  /** The activity name as the group reads it: "corsa", "cyclette". */
  const activityName = (activity: CardioActivity) => t(`workout.cardio.${activity}`).toLowerCase();
  const [saved, setSaved] = useState<WorkoutLog | null>(null);
  const empty: Manual = { date: today, minutes: null, km: null, rpe: null };
  const [manual, setManual] = useState<Manual>(empty);
  useWakeLock(!!running);

  /** Shows what was just saved, read back from the store. */
  const confirm = (id: string) =>
    setSaved(useAppStore.getState().workouts.find((w) => w.id === id) ?? null);

  const summary = (w: WorkoutLog) => {
    const p = w.km ? pace(w.minutes, w.km) : null;
    return [
      t('workout.cardio.saved', { minutes: w.minutes }),
      w.km && t('workout.cardio.savedKm', { km: format.number(w.km) }),
      p && t('workout.cardio.savedPace', { pace: p.minPerKm, kmh: format.number(p.kmh) }),
      w.kcal !== null && t('workout.cardio.savedKcal', { kcal: w.kcal }),
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const addManual = () => {
    if (manual.minutes === null) return;
    actions.logCardio({
      activity: choice,
      date: manual.date,
      minutes: manual.minutes,
      rpe: manual.rpe,
      label: activityName(choice),
      ...(manual.km !== null && { km: manual.km }),
    });
    const latest = useAppStore.getState().workouts.at(-1);
    if (latest) confirm(latest.id);
    setManual(empty);
  };

  return (
    <Page>
      <header className={styles.header}>
        <IconLink href={routeHref({ name: 'plan' })} label={t('workout.cardio.back')}>
          <Icon name="back" />
        </IconLink>
        <h1 className={styles.title}>{t('workout.cardio.title')}</h1>
      </header>

      {saved && (
        <Banner role="status" tone="info">
          {summary(saved)}
        </Banner>
      )}

      {active && !running && <Muted small>{t('workout.busy')}</Muted>}
      {!active && (
        <Segmented
          legend={t('workout.cardio.activity')}
          showLegend
          value={choice}
          onChange={setChoice}
          options={ACTIVITIES.map((value) => ({ value, label: t(`workout.cardio.${value}`) }))}
        />
      )}

      {running && (
        <>
          <Stopwatch startedAt={running.startedAt} />
          <Button
            block
            onClick={() =>
              setSharing({
                kind: 'start',
                context: { what: activityName(running.activity ?? 'run') },
              })
            }
          >
            {t('social.tellDen')}
          </Button>
          <Button variant="primary" block onClick={() => setFinishing(true)}>
            {t('workout.finish')}
          </Button>
          <Button variant="ghost" block onClick={() => setDiscarding(true)}>
            {t('workout.cancel')}
          </Button>
        </>
      )}

      {!active && (
        <>
          <Button
            variant="primary"
            block
            onClick={() => {
              setSaved(null);
              actions.startWorkout({ kind: 'cardio', activity: choice }, Date.now());
            }}
          >
            <Icon name="play" />
            {t('workout.start')}
          </Button>
          <Disclosure summary={t('workout.cardio.manual')}>
            <Stack>
              <Field label={t('workout.cardio.date')}>
                {(control) => (
                  <Input
                    {...control}
                    type="date"
                    max={today}
                    value={manual.date}
                    onChange={(event) =>
                      setManual({ ...manual, date: event.target.value || today })
                    }
                  />
                )}
              </Field>
              <Field label={t('workout.finishDialog.minutes')}>
                {(control) => (
                  <NumberInput
                    {...control}
                    integer
                    min={1}
                    max={600}
                    value={manual.minutes}
                    onCommit={(minutes) => setManual({ ...manual, minutes })}
                  />
                )}
              </Field>
              <Field label={t('workout.finishDialog.km')}>
                {(control) => (
                  <NumberInput
                    {...control}
                    min={0.1}
                    max={500}
                    value={manual.km}
                    onCommit={(km) => setManual({ ...manual, km })}
                  />
                )}
              </Field>
              <Field label={t('workout.finishDialog.rpe')}>
                {(control) => (
                  <NumberInput
                    {...control}
                    integer
                    min={1}
                    max={10}
                    value={manual.rpe}
                    onCommit={(rpe) => setManual({ ...manual, rpe })}
                  />
                )}
              </Field>
              <Button disabled={manual.minutes === null} onClick={addManual}>
                {t('workout.cardio.add')}
              </Button>
            </Stack>
          </Disclosure>
        </>
      )}

      {running && discarding && (
        <DiscardDialog
          cardio
          onConfirm={() => {
            actions.cancelWorkout();
            setDiscarding(false);
          }}
          onClose={() => setDiscarding(false)}
        />
      )}

      {running && finishing && (
        <FinishDialog
          startedAt={running.startedAt}
          withDistance
          onClose={() => setFinishing(false)}
          onSave={({ rpe, minutes, km }) => {
            actions.finishWorkout({
              now: Date.now(),
              rpe,
              minutes,
              ...(km !== undefined && { km }),
              label: activityName(running.activity ?? 'run'),
            });
            setFinishing(false);
            confirm(`c:${running.startedAt}`);
            const saved = useAppStore
              .getState()
              .workouts.find((w) => w.id === `c:${running.startedAt}`);
            if (saved) setSharing({ kind: 'finish', context: workoutContext(saved) });
          }}
        />
      )}
      {sharing && <ShareSheet {...sharing} onClose={() => setSharing(null)} />}
    </Page>
  );
}

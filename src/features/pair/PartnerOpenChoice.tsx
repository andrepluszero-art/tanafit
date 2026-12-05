import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Stack } from '@/components/Layout';
import { PersonBadge } from '@/features/person/PersonBadge';
import { usePartnerOpen } from '@/features/person/useCouple';
import { usePeople } from '@/features/person/usePerson';
import { useSessionLabels } from '@/features/plan/useSessionLabels';
import { DiscardDialog } from '@/features/session/DiscardDialog';
import { neverStarted } from '@/features/workout/shared';
import styles from '@/features/workout/Workout.module.css';
import { actionsFor, useAppStore, usePlanFor } from '@/store';

/**
 * The owner goes on alone while the partner has a workout open on the same session: nothing is
 * thrown away on its own. It is the owner's to save as it is (the sets done so far, the session
 * done for the partner) or to discard. Shows nothing when the partner has no such workout open.
 */
export function PartnerOpenChoice({
  sessionId,
  onResolved,
  card = false,
}: {
  sessionId: string;
  onResolved?: () => void;
  /** Inside another screen (the end of the workout) instead of a screen of its own. */
  card?: boolean;
}) {
  const { t } = useTranslation();
  const people = usePeople();
  const labels = useSessionLabels();
  const open = usePartnerOpen(sessionId);
  const startedAt = useAppStore((store) => store.partner?.state.active?.startedAt ?? 0);
  const session = usePlanFor('p2').plan.sessions.find((s) => s.id === sessionId);
  const [discarding, setDiscarding] = useState(false);
  if (!open || !people.p2) return null;

  return (
    <Stack
      as="section"
      gap={4}
      className={card ? undefined : styles.screen}
      aria-label={t('workout.run.staleTitle')}
    >
      <PersonBadge person={people.p2} />
      <h1 className={styles.name}>{t('workout.run.staleTitle')}</h1>
      <p className={styles.dose}>{t('pair.leave.soloBody', { name: people.p2.name })}</p>
      <Button
        variant="primary"
        className={styles.main}
        onClick={() => {
          // The planned length when known: how long it stayed open means nothing.
          // Exercises never started do not count as done.
          if (session)
            actionsFor('p2').completeSession(
              sessionId,
              neverStarted(session, useAppStore.getState().partner?.setLogs ?? {}),
            );
          actionsFor('p2').finishWorkout({
            now: Date.now(),
            rpe: null,
            ...(session && {
              now: startedAt + session.minutes * 60_000,
              minutes: session.minutes,
              label: labels.name(session),
            }),
          });
          onResolved?.();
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
            actionsFor('p2').discardWorkout(sessionId);
            setDiscarding(false);
            onResolved?.();
          }}
          onClose={() => setDiscarding(false)}
        />
      )}
    </Stack>
  );
}

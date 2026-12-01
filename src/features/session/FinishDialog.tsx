import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { Stack } from '@/components/Layout';
import { NumberInput } from '@/components/NumberInput';
import { Panel } from '@/components/Panel';
import { diffDays } from '@/engine';
import { BackupReminder } from '@/features/backup/BackupReminder';
import { useToday } from '@/lib/useToday';
import { actions, latestBodyWeight, useAppStore } from '@/store';

/** The weight is considered out of date after this many days. */
const STALE_WEIGHT_DAYS = 60;

export type FinishResult = { rpe: number | null; minutes: number; km?: number };

type Props = {
  startedAt: number;
  /** Cardio asks for the distance too. */
  withDistance?: boolean;
  onSave: (result: FinishResult) => void;
  onClose: () => void;
};

/** Asks how hard it was and how long it took; invites to refresh an old weight. */
export function FinishDialog({ startedAt, withDistance = false, onSave, onClose }: Props) {
  const { t } = useTranslation();
  const today = useToday();
  const latest = useAppStore((store) => latestBodyWeight(store.state.bodyWeights));
  const [rpe, setRpe] = useState<number | null>(null);
  const [minutes, setMinutes] = useState(() =>
    Math.min(600, Math.max(1, Math.round((Date.now() - startedAt) / 60_000))),
  );
  const [km, setKm] = useState<number | null>(null);
  const staleWeight = !latest || diffDays(latest.date, today) > STALE_WEIGHT_DAYS;

  return (
    <Dialog title={t('workout.finishDialog.title')} onClose={onClose}>
      <Panel>
        <Stack>
          <Field label={t('workout.finishDialog.minutes')}>
            {(control) => (
              <NumberInput
                {...control}
                integer
                min={1}
                max={600}
                value={minutes}
                onCommit={setMinutes}
              />
            )}
          </Field>
          {withDistance && (
            <Field label={t('workout.finishDialog.km')}>
              {(control) => (
                <NumberInput {...control} min={0.1} max={500} value={km} onCommit={setKm} />
              )}
            </Field>
          )}
          <Field label={t('workout.finishDialog.rpe')}>
            {(control) => (
              <NumberInput {...control} integer min={1} max={10} value={rpe} onCommit={setRpe} />
            )}
          </Field>
          {staleWeight && (
            <Field
              label={t('workout.finishDialog.weight')}
              hint={t('workout.finishDialog.weightInvite')}
            >
              {(control) => (
                <NumberInput
                  {...control}
                  min={25}
                  max={300}
                  value={latest?.kg ?? null}
                  onCommit={(kg) => actions.setBodyWeight(kg, today)}
                />
              )}
            </Field>
          )}
          <BackupReminder />
          <Button
            variant="primary"
            block
            onClick={() => onSave({ rpe, minutes, ...(km !== null && { km }) })}
          >
            {t('workout.finishDialog.save')}
          </Button>
        </Stack>
      </Panel>
    </Dialog>
  );
}

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Muted, Stack } from '@/components/Layout';
import type { LoadedSession, OwnedEquipment } from '@/engine';
import { useFormat } from '@/i18n/useFormat';
import { CATALOG } from '@/store';

import styles from './StartInfo.module.css';
import { startKit } from './startKit';

type Props = {
  session: LoadedSession;
  /** The equipment the person owns (in a pair, the kit of the owner, shared). */
  equipment: OwnedEquipment;
  /** The partner's session when two people train together: the gear is the union of the two. */
  partnerSession?: LoadedSession;
  className?: string;
};

/**
 * Shown before "Start": what to get ready (equipment with the loads, a wall or a chair for the
 * warm-up and the cool-down) and how long it takes in all.
 */
export function StartInfo({ session, equipment, partnerSession, className }: Props) {
  const { t } = useTranslation();
  const { locale, number } = useFormat();

  const kit = useMemo(
    () => startKit(partnerSession ? [session, partnerSession] : [session], CATALOG, equipment),
    [session, partnerSession, equipment],
  );

  const list = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' });
  const parts = [
    ...kit.gear.map(({ id, weights }) =>
      weights.length > 0
        ? t('workout.startInfo.withWeights', {
            gear: t(`equipment.${id}.inline`),
            weights: list.format(weights.map((kg) => number(kg))),
          })
        : t(`equipment.${id}.inline`),
    ),
    ...kit.extras.map((need) =>
      t(`workout.startInfo.need.${need === 'wall|chair' ? 'wallOrChair' : need}`),
    ),
  ];
  // The estimate of the session (in a pair the longer one), not the minutes of the schedule: a
  // custom day can be longer than the budget.
  const minutes = Math.max(session.minutes, partnerSession?.minutes ?? 0);
  const extraMinutes = Math.ceil(kit.warmCoolSeconds / 60);

  return (
    <Stack gap={1} className={className}>
      {parts.length > 0 && (
        <p className={styles.line}>{t('workout.startInfo.needs', { list: list.format(parts) })}</p>
      )}
      <Muted small>{t('workout.startInfo.duration', { minutes, extra: extraMinutes })}</Muted>
    </Stack>
  );
}

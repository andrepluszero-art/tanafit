import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Fieldset } from '@/components/Fieldset';
import { Muted } from '@/components/Layout';
import { ownerTrainingDays } from '@/features/person/status';
import { useFormat } from '@/i18n/useFormat';
import { setPairDays, useAppStore } from '@/store';

import styles from './PairDays.module.css';

/**
 * Next to each training day, a switch "in coppia": where the pair days are chosen. Only with an
 * active partner; without one, couple mode is not shown at all.
 */
export function PairDays() {
  const { t } = useTranslation();
  const format = useFormat();
  const owner = useAppStore((store) => store.state);
  const partner = useAppStore((store) => store.state.partner);
  const trainingDays = useMemo(() => ownerTrainingDays(owner), [owner]);
  if (!partner?.active || trainingDays.length === 0) return null;
  const weekdays = format.weekdays();
  const pairDays = partner.pairDays.filter((day) => trainingDays.includes(day));
  const toggle = (day: number) =>
    setPairDays(
      pairDays.includes(day) ? pairDays.filter((d) => d !== day) : [...pairDays, day],
      trainingDays,
    );

  return (
    <Fieldset legend={`${t('pair.days')} · ${t('pair.daysCount', { count: pairDays.length })}`}>
      <ul className={styles.list}>
        {trainingDays.map((day) => (
          <li key={day}>
            <label className={styles.row}>
              <span className={styles.day}>{weekdays[day]}</span>
              <span className={styles.label}>{t('pair.inPair', { name: partner.name })}</span>
              <input
                type="checkbox"
                role="switch"
                className={styles.switch}
                checked={pairDays.includes(day)}
                onChange={() => toggle(day)}
              />
            </label>
          </li>
        ))}
      </ul>
      <Muted small>{t('pair.daysHint')}</Muted>
    </Fieldset>
  );
}

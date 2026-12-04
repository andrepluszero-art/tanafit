import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { addDays, type IsoDate, type LoadedSession, weekStart } from '@/engine';
import { useFormat } from '@/i18n/useFormat';
import { navigate } from '@/lib/router';
import { actions, isFinished, useAppStore } from '@/store';

import styles from './TodayHero.module.css';
import { useSessionLabels } from './useSessionLabels';

type Props = {
  /** The session shown on the card. */
  current: LoadedSession;
  sessions: readonly LoadedSession[];
  today: IsoDate;
};

/**
 * "Change": pick another unfinished session of the current week to do today, and a way down to the
 * full plan. A session already past is moved to today (the rest of the plan shifts, as with the
 * missed banner); one still to come is simply started now, the plan stays as it is.
 */
export function TodayChange({ current, sessions, today }: Props) {
  const { t } = useTranslation();
  const format = useFormat();
  const labels = useSessionLabels();
  const state = useAppStore((store) => store.state);
  const [open, setOpen] = useState(false);

  const start = weekStart(today);
  const end = addDays(start, 6);
  const others = sessions.filter(
    (other) =>
      other.id !== current.id &&
      other.date >= start &&
      other.date <= end &&
      !isFinished(state, other.id),
  );

  // One session a day: after the one done today, "Change" would start a second one.
  const doneToday = sessions.some((other) => other.date === today && !!state.done[other.id]);

  const pick = (session: LoadedSession) => {
    if (session.date < today) actions.moveSessionToToday(session.id, today);
    navigate({ name: 'allenamento', sessionId: session.id });
  };

  return (
    <div className={styles.extras}>
      <div className={styles.links}>
        {others.length > 0 && !doneToday && (
          <Button size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t('plan.today.change')}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => document.getElementById('all-sessions')?.scrollIntoView?.()}
        >
          {t('plan.today.fullPlan')}
        </Button>
      </div>
      {open && others.length > 0 && !doneToday && (
        <div role="group" aria-label={t('plan.today.changeTitle')} className={styles.choices}>
          <p className={styles.focus}>{t('plan.today.changeTitle')}</p>
          {others.map((session) => (
            <Button key={session.id} block onClick={() => pick(session)}>
              {t('plan.today.changeItem', {
                name: labels.name(session),
                date: format.date(session.date),
              })}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

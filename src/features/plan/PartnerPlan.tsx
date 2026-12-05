import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { ButtonLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DateBadge } from '@/components/DateBadge';
import { Muted, Page, Stack } from '@/components/Layout';
import { Panel } from '@/components/Panel';
import { PersonBand } from '@/features/person/PersonBadge';
import { PersonSelect } from '@/features/person/PersonSelect';
import { partnerStatus } from '@/features/person/status';
import { usePerson } from '@/features/person/usePerson';
import { useFormat } from '@/i18n/useFormat';
import { routeHref } from '@/lib/router';
import { CATALOG, useAppStore, usePlanFor } from '@/store';

import styles from './SessionRow.module.css';
import { useSessionLabels } from './useSessionLabels';
import listStyles from './WeekList.module.css';

/**
 * The partner's plan: the sessions done together, with their own variants and weights. It is a
 * read-only view: the calendar, the equipment and the plan's shape are the owner's, so nothing here
 * edits them (no schedule, no custom plan, no next block, no sharing).
 */
export function PartnerPlan() {
  const { t } = useTranslation();
  const format = useFormat();
  const labels = useSessionLabels();
  const person = usePerson();
  const { plan } = usePlanFor('p2');
  const equipment = useAppStore((store) => store.state.equipment);
  const status = partnerStatus(person.state);
  const note = (key: string) => t(`pair.view.${key}`, { name: person.name });

  return (
    <Page>
      <PersonSelect />
      <PersonBand person={person} />
      <h1>{note('title')}</h1>
      {status !== 'ready' ? (
        <Banner
          tone={status === 'safetyBlocked' ? 'warning' : 'info'}
          actions={
            <ButtonLink size="sm" href={routeHref({ name: 'settings' })}>
              {t('pair.view.settings')}
            </ButtonLink>
          }
        >
          {note(status)}
        </Banner>
      ) : plan.sessions.length === 0 ? (
        <Panel>
          <Stack gap={3}>
            <p>{note('empty')}</p>
            <ButtonLink href={routeHref({ name: 'settings' })}>
              {t('pair.view.settings')}
            </ButtonLink>
          </Stack>
        </Panel>
      ) : (
        <>
          <Muted small>{note('intro')}</Muted>
          <ul className={listStyles.sessions} aria-label={note('title')}>
            {plan.sessions.map((session) => {
              const done = !!person.state.done[session.id];
              const names = session.items.flatMap((item) => {
                const exercise = CATALOG.byId.get(item.exerciseId);
                return exercise ? [format.exercise(exercise, equipment)] : [];
              });
              return (
                <li key={session.id} className={styles.row}>
                  <span className={styles.link}>
                    <DateBadge date={session.date} />
                    <span className={styles.text}>
                      <span className={styles.title}>
                        <strong>{labels.name(session)}</strong>
                        {done && <Chip tone="good">{t('pair.view.done')}</Chip>}
                      </span>
                      <span className={styles.focus}>{labels.focus(session)}</span>
                      <span className={styles.summary}>{names.join(' · ')}</span>
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Page>
  );
}

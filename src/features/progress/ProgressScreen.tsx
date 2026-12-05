import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Disclosure } from '@/components/Disclosure';
import { Muted, Num, Page } from '@/components/Layout';
import { Panel } from '@/components/Panel';
import { ScreenTitle } from '@/components/ScreenTitle';
import { PersonBand } from '@/features/person/PersonBadge';
import { PersonProvider } from '@/features/person/PersonProvider';
import { PersonSelect } from '@/features/person/PersonSelect';
import { usePerson, useViewed } from '@/features/person/usePerson';
import { CATALOG, planExerciseIds, usePlanFor } from '@/store';

import { ConsistencyPanel } from './ConsistencyPanel';
import { ExerciseProgress } from './ExerciseProgress';
import styles from './ProgressScreen.module.css';

/** The owner's progress, or the partner's while a partner is active and chosen. */
export function ProgressScreen() {
  const viewed = useViewed();
  return (
    <PersonProvider person={viewed}>
      <ProgressContent key={viewed} />
    </PersonProvider>
  );
}

function ProgressContent() {
  const { t } = useTranslation();
  const person = usePerson();
  const { plan } = usePlanFor(person.id);
  const block = person.state.block;
  const exercises = planExerciseIds(plan).flatMap((id) => CATALOG.byId.get(id) ?? []);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const expandedId = exercises.some((e) => e.id === selected) ? selected : exercises[0]?.id;

  return (
    <Page>
      <PersonSelect />
      {person.isPartner && <PersonBand person={person} />}
      <ScreenTitle title={t('nav.progress')} intro={t('progress.subtitle', { block })} />

      <ConsistencyPanel />

      {exercises.length === 0 ? (
        <Panel>
          <p>
            {person.isPartner
              ? t('pair.view.progressEmpty', { name: person.name })
              : t('progress.empty')}
          </p>
        </Panel>
      ) : (
        <ul className={styles.list}>
          {exercises.map((exercise) => (
            <li key={exercise.id}>
              <ExerciseProgress
                exercise={exercise}
                sessions={plan.sessions}
                expanded={exercise.id === expandedId}
                onExpand={() => setSelected(exercise.id)}
                edited={plan.capacity[exercise.id]?.source === 'edit'}
              />
            </li>
          ))}
        </ul>
      )}

      <Panel className={styles.explainer}>
        <Disclosure summary={t('progress.explainTitle')}>
          <p>{t('progress.explainBody')}</p>
          <Num className={styles.formula}>{t('progress.explainFormula')}</Num>
          <p>{t('progress.explainExample')}</p>
          <p>{t('progress.explainWhy')}</p>
        </Disclosure>
      </Panel>
      <Muted small>{t('progress.intro')}</Muted>
    </Page>
  );
}

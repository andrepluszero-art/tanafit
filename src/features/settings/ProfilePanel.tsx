import { useTranslation } from 'react-i18next';

import { ButtonLink } from '@/components/Button';
import { Field } from '@/components/Field';
import { Grid } from '@/components/Grid';
import { Muted, Row, Stack } from '@/components/Layout';
import { NumberInput } from '@/components/NumberInput';
import { Section } from '@/components/Section';
import { Segmented } from '@/components/Segmented';
import { type Goal, levelsAt, type Sex, type Zone } from '@/engine';
import { routeHref } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import { actions, latestBodyWeight, useAppStore } from '@/store';

const SEXES: readonly Sex[] = ['male', 'female'];
const ZONE_LIST: readonly Zone[] = ['push', 'pull', 'legs', 'posterior', 'core'];
const GOALS: readonly Goal[] = ['hypertrophy', 'strength', 'endurance'];

export function ProfilePanel() {
  const { t } = useTranslation();
  const today = useToday();
  const profile = useAppStore((store) => store.state.profile);
  const tested = useAppStore((store) => store.state.fitnessTest !== null);
  const weight = useAppStore((store) => latestBodyWeight(store.state.bodyWeights)?.kg ?? null);

  return (
    <Section title={t('settings.profile.title')}>
      <Grid>
        <Field label={t('settings.profile.age')}>
          {(control) => (
            <NumberInput
              {...control}
              integer
              min={10}
              max={110}
              value={profile.age}
              onCommit={(age) => actions.setProfile({ age })}
            />
          )}
        </Field>
        <Field label={t('settings.profile.height')}>
          {(control) => (
            <NumberInput
              {...control}
              min={120}
              max={230}
              value={profile.heightCm}
              onCommit={(heightCm) => actions.setProfile({ heightCm })}
            />
          )}
        </Field>
        <Field label={t('settings.profile.weight')}>
          {(control) => (
            <NumberInput
              {...control}
              min={25}
              max={300}
              value={weight}
              onCommit={(kg) => actions.setBodyWeight(kg, today)}
            />
          )}
        </Field>
      </Grid>
      <Segmented
        legend={t('settings.profile.sex')}
        showLegend
        value={profile.sex}
        onChange={(sex) => actions.setProfile({ sex })}
        options={SEXES.map((value) => ({ value, label: t(`sex.${value}`) }))}
      />
      <Stack gap={1} as="section" aria-label={t('settings.profile.levels')}>
        <strong>{t('settings.profile.levels')}</strong>
        {tested ? (
          <ul>
            {ZONE_LIST.map((zone) => (
              <li key={zone}>
                {t(`zones.${zone}`)}: {t(`levelNames.${levelsAt(profile, '9999-12-31')[zone]}`)}
              </li>
            ))}
          </ul>
        ) : (
          <Muted small>{t('settings.profile.testNever')}</Muted>
        )}
        <Row>
          <ButtonLink size="sm" href={routeHref({ name: 'benvenuto', step: 'test' })}>
            {t('settings.profile.redoTest')}
          </ButtonLink>
          <ButtonLink size="sm" href={routeHref({ name: 'benvenuto', step: 'safety' })}>
            {t('settings.profile.redoSafety')}
          </ButtonLink>
        </Row>
      </Stack>
      <Segmented
        legend={t('settings.profile.goal')}
        showLegend
        value={profile.goal}
        onChange={(goal) => actions.setProfile({ goal })}
        options={GOALS.map((value) => ({ value, label: t(`goal.${value}`) }))}
      />
    </Section>
  );
}

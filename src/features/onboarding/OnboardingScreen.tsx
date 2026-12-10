import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button, ButtonLink } from '@/components/Button';
import { Field } from '@/components/Field';
import { Muted, Page, Stack } from '@/components/Layout';
import { NumberInput } from '@/components/NumberInput';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Segmented } from '@/components/Segmented';
import { type FitnessTestResult, levelsAt, type Sex, type Zone } from '@/engine';
import { AvatarField } from '@/features/person/AvatarField';
import { GoalField } from '@/features/person/GoalField';
import { PersonBand } from '@/features/person/PersonBadge';
import { getPersonState, usePerson } from '@/features/person/usePerson';
import { EquipmentPanel } from '@/features/settings/EquipmentPanel';
import { SchedulePanel } from '@/features/settings/SchedulePanel';
import { navigate, type OnboardingStep, routeHref } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import { latestBodyWeight, needsMinorAck, type Person, useAppStore } from '@/store';

import { safetyQuestions, type TestKind, testSteps } from './constants';
import styles from './Onboarding.module.css';
import { TestStep, type TestValue } from './TestStep';

const AGE_RANGE = { min: 10, max: 110 } as const; // same limits as the stored profile
const SEXES: readonly Sex[] = ['male', 'female'];
const ZONE_LIST: readonly Zone[] = ['push', 'pull', 'legs', 'posterior', 'core'];
const RESULT_KEY = {
  push: 'push',
  pull: 'pull',
  chair: 'chairStand',
  bridge: 'bridge',
  plank: 'plank',
} as const satisfies Record<TestKind, keyof FitnessTestResult>;

type Step =
  | { k: 'welcome' }
  | { k: 'age' }
  | { k: 'weight' }
  | { k: 'minor' }
  | { k: 'setup' }
  | { k: 'safety'; i: number }
  | { k: 'flagged' }
  | { k: 'test'; i: number }
  | { k: 'done' };

/** The first step still missing after the age (and the parent's confirmation). */
function stepAfterMinor(person: Person): Step | undefined {
  const state = getPersonState(person);
  if (state.safety === null) return { k: 'safety', i: 0 };
  if (state.safety.flagged) return { k: 'flagged' };
  return state.fitnessTest === null ? { k: 'test', i: 0 } : undefined;
}

function initialStep(requested: OnboardingStep | undefined, person: Person): Step {
  const state = getPersonState(person);
  // `step=test` is only a shortcut for a person who is already cleared: the missing steps come first.
  if (requested === 'safety') return { k: 'safety', i: 0 };
  if (state.profile.age === null) return { k: 'welcome' };
  // Age lowered under 14 from the profile: the parent confirms before anything else.
  if (needsMinorAck(state)) return { k: 'minor' };
  if (state.safety === null) return { k: 'safety', i: 0 };
  if (state.safety.flagged) return { k: 'flagged' };
  return { k: 'test', i: 0 };
}

/**
 * A screen of the first launch. For the partner of couple mode (see `PersonProvider`) it carries
 * the partner's band on top and a way out: "Annulla" goes back to their profile.
 */
function Frame({ children, leave = true }: { children: ReactNode; leave?: boolean }) {
  const { t } = useTranslation();
  const person = usePerson();
  return (
    // Centred in the height of the screen (data-center lets the shell give it all the height).
    <Page data-center="" className={styles.centered}>
      {person.isPartner && <PersonBand person={person} />}
      {children}
      {person.isPartner && leave && (
        <Button variant="ghost" onClick={() => navigate({ name: 'partner' })}>
          {t('common.cancel')}
        </Button>
      )}
    </Page>
  );
}

/**
 * First launch: welcome, age, safety questions, the four tests. Also reached from the profile to
 * redo them. Run for the partner of couple mode it asks the same questions about them, and skips
 * the equipment and the days (shared with the owner).
 */
export function OnboardingScreen({ requested }: { requested?: OnboardingStep }) {
  const { t } = useTranslation();
  const today = useToday();
  const { id: personId, state, actions, name, isPartner } = usePerson();
  const profile = state.profile;
  // Texts that name the person: own wording for the partner ("Quanti anni ha Giulia?").
  const tx = (key: string) =>
    isPartner ? t(`onboarding.partner.${key}`, { name }) : t(`onboarding.${key}`);
  // The pull-up test is only offered to who declared the bar.
  const kinds = testSteps(useAppStore((store) => store.state.equipment.bar === true));
  const [step, setStep] = useState<Step>(() => initialStep(requested, personId));
  const [ageMissing, setAgeMissing] = useState(false);
  const [results, setResults] = useState<Partial<Record<(typeof RESULT_KEY)[TestKind], TestValue>>>(
    {},
  );

  const afterAge = () => {
    // Read the store: the field commits on blur, just before this click.
    const current = getPersonState(personId);
    if (current.profile.age === null) {
      setAgeMissing(true);
      return;
    }
    setAgeMissing(false);
    setStep(isPartner ? { k: 'weight' } : needsMinorAck(current) ? { k: 'minor' } : setupStep());
  };

  const afterWeight = () =>
    setStep(needsMinorAck(getPersonState(personId)) ? { k: 'minor' } : setupStep());

  // On a first launch the equipment starts empty: the user ticks what they really own, so nobody
  // gets a plan for gear they lack (the sample state owns a full home gym). Once only.
  const cleared = useRef(false);
  const setupStep = (): Step => {
    const current = getPersonState(personId);
    // The partner uses the owner's equipment and days: there is nothing to set up for them.
    if (isPartner || current.safety !== null || current.fitnessTest !== null)
      return stepAfterMinor(personId) ?? { k: 'done' };
    if (!cleared.current) {
      cleared.current = true;
      for (const [id, owned] of Object.entries(current.equipment))
        if (owned) actions.toggleEquipment(id as keyof typeof current.equipment);
    }
    return { k: 'setup' };
  };

  const questions = safetyQuestions(profile.sex);
  const answer = (i: number, yes: boolean) => {
    if (yes) {
      actions.saveSafety(true, today);
      setStep({ k: 'flagged' });
    } else if (i < questions.length - 1) {
      setStep({ k: 'safety', i: i + 1 });
    } else {
      actions.saveSafety(false, today);
      setStep({ k: 'test', i: 0 });
    }
  };

  const testResult = (i: number, value: TestValue) => {
    const next = { ...results, [RESULT_KEY[kinds[i] ?? 'push']]: value };
    setResults(next);
    if (i < kinds.length - 1) {
      setStep({ k: 'test', i: i + 1 });
      return;
    }
    actions.saveFitnessTest({
      date: today,
      push: (next.push ?? null) as FitnessTestResult['push'],
      ...(kinds.includes('pull') && { pull: (next.pull ?? null) as FitnessTestResult['pull'] }),
      chairStand: (next.chairStand ?? null) as FitnessTestResult['chairStand'],
      bridge: (next.bridge ?? null) as FitnessTestResult['bridge'],
      plank: (next.plank ?? null) as FitnessTestResult['plank'],
    });
    setStep({ k: 'done' });
  };

  const backButton = (to: Step) => (
    <Button variant="ghost" onClick={() => setStep(to)}>
      {t('onboarding.back')}
    </Button>
  );

  switch (step.k) {
    case 'welcome':
      return (
        <Frame>
          <ScreenTitle title={tx('welcome.title')} intro={tx('welcome.intro')} />
          <Banner tone="info">{t('onboarding.disclaimer')}</Banner>
          <Button variant="primary" block onClick={() => setStep({ k: 'age' })}>
            {t('onboarding.next')}
          </Button>
        </Frame>
      );

    case 'age':
      return (
        <Frame>
          <ScreenTitle title={tx('age.title')} intro={t('onboarding.age.why')} />
          <Field label={tx('age.label')}>
            {(control) => (
              <NumberInput
                {...control}
                integer
                min={AGE_RANGE.min}
                max={AGE_RANGE.max}
                value={profile.age}
                onCommit={(age) => actions.setAgeAndSex(age, profile.sex)}
              />
            )}
          </Field>
          <Segmented
            legend={t('onboarding.age.sex')}
            showLegend
            value={profile.sex}
            onChange={(sex) =>
              profile.age === null
                ? actions.setProfile({ sex })
                : actions.setAgeAndSex(profile.age, sex)
            }
            options={SEXES.map((value) => ({ value, label: t(`sex.${value}`) }))}
          />
          <Muted small>{t('onboarding.age.sexWhy')}</Muted>
          {ageMissing && <Banner role="alert">{t('onboarding.age.missing')}</Banner>}
          <div className={styles.actions}>
            {backButton({ k: 'welcome' })}
            <Button variant="primary" onClick={afterAge}>
              {t('onboarding.next')}
            </Button>
          </div>
        </Frame>
      );

    case 'weight':
      return (
        <Frame>
          <ScreenTitle title={tx('weight.title')} intro={tx('weight.why')} />
          <Field label={tx('weight.label')}>
            {(control) => (
              <NumberInput
                {...control}
                min={25}
                max={300}
                value={latestBodyWeight(state.bodyWeights)?.kg ?? null}
                onCommit={(kg) => actions.setBodyWeight(kg, today)}
              />
            )}
          </Field>
          <AvatarField
            sex={profile.sex}
            shape={profile.shape}
            build={profile.build}
            onChange={(look) => actions.setProfile(look)}
          />
          <GoalField
            legend={t('pair.goal', { name })}
            value={profile.goal}
            onChange={(goal) => actions.setProfile({ goal })}
          />
          <div className={styles.actions}>
            {backButton({ k: 'age' })}
            <Button onClick={afterWeight}>{tx('weight.skip')}</Button>
            <Button variant="primary" onClick={afterWeight}>
              {t('onboarding.next')}
            </Button>
          </div>
        </Frame>
      );

    case 'minor':
      return (
        <Frame>
          <ScreenTitle title={tx('minor.title')} />
          <Banner tone="info">{t('onboarding.minor.body')}</Banner>
          <div className={styles.actions}>
            {backButton({ k: 'age' })}
            <Button
              variant="primary"
              onClick={() => {
                actions.confirmMinor(today);
                const next = setupStep();
                if (next.k !== 'done') setStep(next);
                else navigate(isPartner ? { name: 'partner' } : { name: 'plan' });
              }}
            >
              {tx('minor.confirm')}
            </Button>
          </div>
        </Frame>
      );

    case 'setup':
      return (
        <Frame>
          <ScreenTitle title={t('onboarding.setup.title')} intro={t('onboarding.setup.intro')} />
          <EquipmentPanel quiet />
          <SchedulePanel basic />
          <div className={styles.actions}>
            {backButton({ k: 'age' })}
            <Button
              variant="primary"
              onClick={() => setStep(stepAfterMinor(personId) ?? { k: 'done' })}
            >
              {t('onboarding.next')}
            </Button>
          </div>
        </Frame>
      );

    case 'safety': {
      const { i } = step;
      return (
        <Frame>
          <ScreenTitle
            title={tx('safety.title')}
            intro={t('onboarding.safety.progress', { n: i + 1, total: questions.length })}
          />
          <h2>{t(`onboarding.safety.q.${questions[i] ?? 'doctor'}`)}</h2>
          <div className={styles.actions}>
            <Button onClick={() => answer(i, true)}>{t('onboarding.safety.yes')}</Button>
            <Button onClick={() => answer(i, false)}>{t('onboarding.safety.no')}</Button>
          </div>
          {backButton(i === 0 ? { k: 'age' } : { k: 'safety', i: i - 1 })}
        </Frame>
      );
    }

    case 'flagged':
      return (
        <Frame>
          <ScreenTitle title={tx('flagged.title')} />
          <Banner tone="warning" role="alert">
            {tx('flagged.body')}
          </Banner>
          {isPartner && <Banner tone="info">{tx('flagged.pair')}</Banner>}
          <Muted>{t('onboarding.disclaimer')}</Muted>
          <Button variant="primary" block onClick={() => setStep({ k: 'safety', i: 0 })}>
            {t('onboarding.flagged.redo')}
          </Button>
          {isPartner ? (
            <ButtonLink block href={routeHref({ name: 'partner' })}>
              {t('onboarding.partner.toSettings')}
            </ButtonLink>
          ) : (
            <ButtonLink block href={routeHref({ name: 'stretching' })}>
              {t('onboarding.flagged.stretch')}
            </ButtonLink>
          )}
        </Frame>
      );

    case 'test': {
      const { i } = step;
      const kind = kinds[i] ?? 'push';
      return (
        <Frame>
          <ScreenTitle
            title={t('onboarding.test.title')}
            intro={t('onboarding.test.progress', { n: i + 1, total: kinds.length })}
          />
          <TestStep
            key={kind}
            kind={kind}
            sex={profile.sex}
            onResult={(value) => testResult(i, value)}
          />
          {backButton(i === 0 ? { k: 'safety', i: questions.length - 1 } : { k: 'test', i: i - 1 })}
        </Frame>
      );
    }

    case 'done':
      return (
        <Frame leave={false}>
          <ScreenTitle title={t('onboarding.done.title')} />
          <Banner tone="info" role="status">
            {t('onboarding.saved')}
          </Banner>
          <Stack gap={1} as="section" aria-label={tx('done.levels')}>
            <h2>{tx('done.levels')}</h2>
            <ul>
              {ZONE_LIST.map((zone) => (
                <li key={zone}>
                  {t(`zones.${zone}`)}: {t(`levelNames.${levelsAt(profile, '9999-12-31')[zone]}`)}
                </li>
              ))}
            </ul>
          </Stack>
          <Button
            variant="primary"
            block
            onClick={() => navigate(isPartner ? { name: 'partner' } : { name: 'plan' })}
          >
            {isPartner ? t('onboarding.partner.toSettings') : t('onboarding.done.toPlan')}
          </Button>
        </Frame>
      );
  }
}

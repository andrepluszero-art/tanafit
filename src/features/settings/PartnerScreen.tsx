import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { BackLink } from '@/components/BackLink';
import { Banner } from '@/components/Banner';
import { Button, ButtonLink } from '@/components/Button';
import { Field, Input } from '@/components/Field';
import { Muted, Page, Row, Stack } from '@/components/Layout';
import { NumberInput } from '@/components/NumberInput';
import { Section } from '@/components/Section';
import { AvatarField } from '@/features/person/AvatarField';
import { GoalField } from '@/features/person/GoalField';
import { ProfileHeader } from '@/features/person/ProfileHeader';
import { ownerTrainingDays, partnerStatus } from '@/features/person/status';
import { usePeople } from '@/features/person/usePerson';
import { useFormat } from '@/i18n/useFormat';
import { navigate, routeHref } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import {
  actionsFor,
  deactivatePartner,
  deletePartner,
  latestBodyWeight,
  renamePartner,
  useAppStore,
} from '@/store';

import { EraseDialog, MAX_PARTNER_NAME } from './PairPanel';

/**
 * The partner's profile (same shape as yours): name, goal, weight, look, where they stand with the
 * first launch, the pair days (chosen in "Modifica piano") and, at the bottom, removing them.
 * Without an active partner there is nothing here: it goes back to your profile.
 */
export function PartnerScreen() {
  const active = useAppStore((store) => !!store.partner && !!store.state.partner?.active);
  useEffect(() => {
    if (!active) navigate({ name: 'profilo' }, { replace: true });
  }, [active]);
  return active ? <PartnerProfile /> : null;
}

function PartnerProfile() {
  const { t } = useTranslation();
  const format = useFormat();
  const people = usePeople();
  const partner = useAppStore((store) => store.state.partner);
  const status = useAppStore((store) =>
    store.partner ? partnerStatus(store.partner.state) : null,
  );
  const owner = useAppStore((store) => store.state);
  const goal = useAppStore((store) => store.partner?.state.profile.goal ?? 'hypertrophy');
  const sex = useAppStore((store) => store.partner?.state.profile.sex ?? 'female');
  const shape = useAppStore((store) => store.partner?.state.profile.shape);
  const build = useAppStore((store) => store.partner?.state.profile.build);
  const weight = useAppStore((store) =>
    store.partner ? (latestBodyWeight(store.partner.state.bodyWeights)?.kg ?? null) : null,
  );
  const today = useToday();
  const trainingDays = useMemo(() => ownerTrainingDays(owner), [owner]);
  const [removing, setRemoving] = useState(false);
  const [erasing, setErasing] = useState(false);
  const label = people.p2;
  if (!partner || !label) return null;
  const weekdays = format.weekdays();
  const pairDays = partner.pairDays.filter((day) => trainingDays.includes(day));

  return (
    <Page>
      <BackLink />
      <ProfileHeader person={label} subtitle={t('pair.profileSub')} />

      <Section title={t('pair.statusTitle')}>
        {status === 'incomplete' && (
          <Banner
            actions={
              <Button size="sm" onClick={() => navigate({ name: 'benvenuto', person: 'p2' })}>
                {t('pair.continue')}
              </Button>
            }
          >
            {t('pair.incomplete', { name: partner.name })}
          </Banner>
        )}
        {status === 'safetyBlocked' && (
          <Banner
            tone="warning"
            role="alert"
            actions={
              <Button
                size="sm"
                onClick={() => navigate({ name: 'benvenuto', step: 'safety', person: 'p2' })}
              >
                {t('pair.redo')}
              </Button>
            }
          >
            {t('pair.blocked', { name: partner.name })}
          </Banner>
        )}
        {status === 'ready' && <Muted small>{t('pair.ready', { name: partner.name })}</Muted>}
      </Section>

      <Section title={t('pair.whoTitle')}>
        <Field label={t('pair.rename')}>
          {(control) => (
            <Input
              {...control}
              key={partner.name}
              defaultValue={partner.name}
              maxLength={MAX_PARTNER_NAME}
              autoComplete="off"
              onBlur={(event) => {
                if (event.target.value.trim()) renamePartner(event.target.value);
                else event.target.value = partner.name;
              }}
            />
          )}
        </Field>
        <Field
          label={t('pair.weight', { name: partner.name })}
          hint={t('pair.weightHint', { name: partner.name })}
        >
          {(control) => (
            <NumberInput
              {...control}
              min={25}
              max={300}
              value={weight}
              onCommit={(kg) => actionsFor('p2').setBodyWeight(kg, today)}
            />
          )}
        </Field>
        <GoalField
          legend={t('pair.goal', { name: partner.name })}
          value={goal}
          onChange={(next) => actionsFor('p2').setProfile({ goal: next })}
        />
        <AvatarField
          sex={sex}
          shape={shape}
          build={build}
          onChange={(look) => actionsFor('p2').setProfile(look)}
        />
      </Section>

      <Section title={t('pair.trainTitle')}>
        <Stack gap={2}>
          <strong>
            {t('pair.days')} · {t('pair.daysCount', { count: pairDays.length })}
          </strong>
          <Muted small>
            {trainingDays.length === 0
              ? t('pair.noDays')
              : pairDays.length === 0
                ? t('pair.daysNone')
                : pairDays.map((day) => weekdays[day]).join(', ')}
          </Muted>
          <Row>
            <ButtonLink size="sm" href={routeHref({ name: 'modifica' })}>
              {t('pair.daysEdit')}
            </ButtonLink>
          </Row>
        </Stack>
        <Muted small>{t('pair.progressNote', { name: partner.name })}</Muted>
      </Section>

      {removing ? (
        <Stack gap={2}>
          <strong>{t('pair.removeTitle', { name: partner.name })}</strong>
          <Muted small>{t('pair.removeBody', { name: partner.name })}</Muted>
          <Row>
            <Button
              variant="primary"
              onClick={() => {
                deactivatePartner();
                setRemoving(false);
              }}
            >
              {t('pair.keep')}
            </Button>
            <Button variant="danger" onClick={() => setErasing(true)}>
              {t('pair.erase')}
            </Button>
            <Button variant="ghost" onClick={() => setRemoving(false)}>
              {t('common.cancel')}
            </Button>
          </Row>
        </Stack>
      ) : (
        <Row>
          <Button variant="danger" onClick={() => setRemoving(true)}>
            {t('pair.remove')}
          </Button>
        </Row>
      )}
      {erasing && (
        <EraseDialog
          name={partner.name}
          onClose={() => setErasing(false)}
          onConfirm={() => {
            deletePartner();
            setErasing(false);
            navigate({ name: 'profilo' }, { replace: true });
          }}
        />
      )}
    </Page>
  );
}

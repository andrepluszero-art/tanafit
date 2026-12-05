import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field, Input } from '@/components/Field';
import { Fieldset } from '@/components/Fieldset';
import { Icon } from '@/components/Icon';
import { Muted, Row, Stack } from '@/components/Layout';
import { NumberInput } from '@/components/NumberInput';
import { Section } from '@/components/Section';
import { AvatarField } from '@/features/person/AvatarField';
import { GoalField } from '@/features/person/GoalField';
import { PersonBadge } from '@/features/person/PersonBadge';
import { ownerTrainingDays, partnerStatus } from '@/features/person/status';
import { usePeople } from '@/features/person/usePerson';
import { useFormat } from '@/i18n/useFormat';
import { navigate } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import {
  actionsFor,
  addPartner,
  deactivatePartner,
  deletePartner,
  latestBodyWeight,
  reactivatePartner,
  renamePartner,
  setPairDays,
  useAppStore,
} from '@/store';

import styles from './PairPanel.module.css';

const MAX_NAME = 30;

/**
 * "Allenarsi in due": the only place where couple mode shows up while there is no active partner.
 * Without a partner it is a line of explanation and one button.
 */
export function PairPanel() {
  const { t } = useTranslation();
  const partner = useAppStore((store) => store.state.partner);
  return (
    <Section title={t('pair.title')} description={partner?.active ? undefined : t('pair.intro')}>
      {!partner ? <AddPartner /> : partner.active ? <ActivePartner /> : <RemovedPartner />}
    </Section>
  );
}

function AddPartner() {
  const { t } = useTranslation();
  const today = useToday();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [missing, setMissing] = useState(false);

  if (!adding) {
    return (
      <Row>
        <Button onClick={() => setAdding(true)}>{t('pair.add')}</Button>
      </Row>
    );
  }
  const start = () => {
    if (!name.trim()) {
      setMissing(true);
      return;
    }
    addPartner(name, today);
    navigate({ name: 'benvenuto', person: 'p2' });
  };
  return (
    <Stack gap={3}>
      <Field label={t('pair.nameLabel')} hint={t('pair.nameHint')}>
        {(control) => (
          <Input
            {...control}
            value={name}
            maxLength={MAX_NAME}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      {missing && !name.trim() && <Banner role="alert">{t('pair.nameMissing')}</Banner>}
      <Row>
        <Button variant="primary" onClick={start}>
          {t('pair.start')}
        </Button>
        <Button variant="ghost" onClick={() => setAdding(false)}>
          {t('common.cancel')}
        </Button>
      </Row>
    </Stack>
  );
}

function ActivePartner() {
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

  const toggle = (day: number) =>
    setPairDays(
      pairDays.includes(day) ? pairDays.filter((d) => d !== day) : [...pairDays, day],
      trainingDays,
    );

  return (
    <Stack gap={4}>
      <div className={styles.who}>
        <PersonBadge person={label} />
      </div>
      <Field label={t('pair.rename')}>
        {(control) => (
          <Input
            {...control}
            key={partner.name}
            defaultValue={partner.name}
            maxLength={MAX_NAME}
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

      <Fieldset legend={`${t('pair.days')} · ${t('pair.daysCount', { count: pairDays.length })}`}>
        {trainingDays.length === 0 ? (
          <Muted small>{t('pair.noDays')}</Muted>
        ) : (
          <div className={styles.days}>
            {trainingDays.map((day) => (
              <button
                key={day}
                type="button"
                className={styles.day}
                aria-pressed={pairDays.includes(day)}
                onClick={() => toggle(day)}
              >
                {pairDays.includes(day) && <Icon name="check" />}
                {weekdays[day]}
              </button>
            ))}
          </div>
        )}
        <Muted small>{t('pair.daysHint')}</Muted>
      </Fieldset>
      <Muted small>{t('pair.progressNote', { name: partner.name })}</Muted>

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
          <Button onClick={() => setRemoving(true)}>{t('pair.remove')}</Button>
        </Row>
      )}
      {erasing && (
        <EraseDialog
          name={partner.name}
          onClose={() => setErasing(false)}
          onConfirm={() => {
            deletePartner();
            setErasing(false);
          }}
        />
      )}
    </Stack>
  );
}

/** A partner switched off with their data kept: bring them back, or delete the data for good. */
function RemovedPartner() {
  const { t } = useTranslation();
  const people = usePeople();
  const [erasing, setErasing] = useState(false);
  const label = people.p2;
  if (!label) return null;
  return (
    <Stack gap={3}>
      <Muted>{t('pair.removed', { name: label.name })}</Muted>
      <Row>
        <Button variant="primary" onClick={reactivatePartner}>
          {t('pair.reactivate', { name: label.name })}
        </Button>
        <Button variant="danger" onClick={() => setErasing(true)}>
          {t('pair.eraseOnly', { name: label.name })}
        </Button>
      </Row>
      {erasing && (
        <EraseDialog
          name={label.name}
          onClose={() => setErasing(false)}
          onConfirm={() => {
            deletePartner();
            setErasing(false);
          }}
        />
      )}
    </Stack>
  );
}

/** Asks before the partner's data is deleted for good. */
function EraseDialog({
  name,
  onConfirm,
  onClose,
}: {
  name: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog title={t('pair.eraseTitle', { name })} onClose={onClose}>
      <Stack>
        <Muted>{t('pair.eraseBody', { name })}</Muted>
        <Button variant="danger" block onClick={onConfirm}>
          {t('pair.eraseConfirm', { name })}
        </Button>
        <Button block onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </Stack>
    </Dialog>
  );
}

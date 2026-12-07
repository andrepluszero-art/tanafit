import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button, ButtonLink } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field, Input } from '@/components/Field';
import { Muted, Row, Stack } from '@/components/Layout';
import { Section } from '@/components/Section';
import { PersonBadge } from '@/features/person/PersonBadge';
import { partnerStatus } from '@/features/person/status';
import { usePeople } from '@/features/person/usePerson';
import { cx } from '@/lib/cx';
import { navigate, routeHref } from '@/lib/router';
import { useToday } from '@/lib/useToday';
import {
  addPartner,
  deactivatePartner,
  deletePartner,
  reactivatePartner,
  useAppStore,
} from '@/store';

import styles from './PairPanel.module.css';

export const MAX_PARTNER_NAME = 30;

/**
 * "Allenarsi in due", the card at the bottom of your profile: the only place where couple mode shows
 * up while there is no active partner (a line of explanation and one button). With a partner it
 * leads to their profile; with one removed and their data kept it brings them back or deletes it.
 */
export function PairPanel() {
  const { t } = useTranslation();
  const partner = useAppStore((store) => store.state.partner);
  return (
    <Section title={t('pair.title')} description={partner?.active ? undefined : t('pair.intro')}>
      {!partner ? <AddPartner /> : partner.active ? <ActiveCard /> : <RemovedPartner />}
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
            maxLength={MAX_PARTNER_NAME}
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

/** The active partner in your profile: who, whether they can train, and the way to their profile. */
function ActiveCard() {
  const { t } = useTranslation();
  const people = usePeople();
  const status = useAppStore((store) =>
    store.partner ? partnerStatus(store.partner.state) : null,
  );
  const name = useAppStore((store) => store.state.partner?.name ?? '');
  const label = people.p2;
  // The partner is on but their data cannot be read: say so, and keep the way out.
  if (!label || !status) {
    return (
      <Stack gap={3}>
        <Banner tone="warning" role="alert">
          {t('pair.unreadable', { name })}
        </Banner>
        <RemovePartner name={name} />
      </Stack>
    );
  }
  return (
    <Stack gap={2}>
      <Row justify="between">
        <PersonBadge person={label} />
        <span className={cx(styles.status, status !== 'ready' && styles.statusWarn)}>
          {t(`pair.status.${status}`)}
        </span>
      </Row>
      <Muted small>{t('pair.cardHint', { name: label.name })}</Muted>
      <Row>
        <ButtonLink size="sm" href={routeHref({ name: 'partner' })}>
          {t('pair.open', { name: label.name })}
        </ButtonLink>
      </Row>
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
export function EraseDialog({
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

/**
 * Removing the partner: keep their data to add them back later, or delete everything (asked
 * again in a dialog). Shared by their profile and by the card of your profile.
 */
export function RemovePartner({ name, onErased }: { name: string; onErased?: () => void }) {
  const { t } = useTranslation();
  const [removing, setRemoving] = useState(false);
  const [erasing, setErasing] = useState(false);
  return (
    <>
      {removing ? (
        <Stack gap={2}>
          <strong>{t('pair.removeTitle', { name })}</strong>
          <Muted small>{t('pair.removeBody', { name })}</Muted>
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
          name={name}
          onClose={() => setErasing(false)}
          onConfirm={() => {
            deletePartner();
            setErasing(false);
            onErased?.();
          }}
        />
      )}
    </>
  );
}

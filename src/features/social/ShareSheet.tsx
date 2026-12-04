import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field, Input } from '@/components/Field';
import { Stack } from '@/components/Layout';
import { Panel } from '@/components/Panel';
import type { IsoDate } from '@/engine';
import {
  type MessageContext,
  type MessageKind,
  pickVariant,
  renderMessage,
  VARIANTS,
} from '@/social/messages';
import { shareText } from '@/social/share';
import { actions, useAppStore } from '@/store';

import styles from './ShareSheet.module.css';

type Props = {
  kind: MessageKind;
  context: Omit<MessageContext, 'name'>;
  /** Set for a weekly summary: the Monday of the week it is about. */
  weeklyFor?: IsoDate;
  /** Extra actions shown under the message, for example the calendar event. */
  extra?: ReactNode;
  onClose: () => void;
};

/** Shows the message for the group, lets the user draw another one, and sends it. */
export function ShareSheet({ kind, context, weeklyFor, extra, onClose }: Props) {
  const { t } = useTranslation();
  const social = useAppStore((store) => store.state.social);
  const [index, setIndex] = useState(() =>
    pickVariant(kind, social.recent[kind] ?? [], Math.random),
  );
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<'manual' | 'noShare' | 'noLink' | 'openedNoCopy' | null>(
    null,
  );

  if (!social.displayName) {
    return (
      <Dialog title={t('social.sheet.title')} onClose={onClose}>
        <Panel>
          <Stack>
            <Field label={t('social.sheet.name')} hint={t('social.sheet.nameHint')}>
              {(control) => (
                <Input
                  {...control}
                  maxLength={30}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
              )}
            </Field>
            <Button
              variant="primary"
              block
              disabled={!draft.trim()}
              onClick={() => actions.setSocial({ displayName: draft.trim() })}
            >
              {t('social.sheet.continue')}
            </Button>
          </Stack>
        </Panel>
      </Dialog>
    );
  }

  const text = renderMessage(VARIANTS[kind][index] ?? '', { ...context, name: social.displayName });

  const send = async () => {
    const result = await shareText(text, social.shareMode, social.chatLink);
    if (result === 'cancelled') return;
    if (result === 'manual' || result === 'noShare' || result === 'noLink') {
      setNotice(result);
      return;
    }
    actions.markShared(kind, index, weeklyFor);
    if (result === 'openedNoCopy') {
      // Signal is open: the sheet stays, with the text to copy.
      setNotice('openedNoCopy');
      return;
    }
    onClose();
  };

  return (
    <Dialog title={t('social.sheet.title')} onClose={onClose}>
      <Panel>
        <Stack>
          {/* Always visible and selectable: the fallback when sharing is not possible. */}
          <p className={styles.text}>{text}</p>
          {notice && (
            <Banner role="status" tone="info">
              {t(`social.sheet.${notice}`)}
            </Banner>
          )}
          <Button
            variant="primary"
            block
            onClick={() => {
              void send();
            }}
          >
            {t('social.sheet.send')}
          </Button>
          <Button
            block
            onClick={() => {
              setNotice(null);
              setIndex(pickVariant(kind, [...(social.recent[kind] ?? []), index], Math.random));
            }}
          >
            {t('social.sheet.regenerate')}
          </Button>
          {extra}
          <Button variant="ghost" block onClick={onClose}>
            {t('social.sheet.skip')}
          </Button>
        </Stack>
      </Panel>
    </Dialog>
  );
}

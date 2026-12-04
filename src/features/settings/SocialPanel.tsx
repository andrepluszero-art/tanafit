import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Field, Input } from '@/components/Field';
import { Section } from '@/components/Section';
import { Segmented } from '@/components/Segmented';
import { findChatLink } from '@/social/share';
import { actions, useAppStore } from '@/store';

/** Name shown in the messages, how they are sent and the saved Signal chat link. */
export function SocialPanel() {
  const { t } = useTranslation();
  const social = useAppStore((store) => store.state.social);
  const [link, setLink] = useState(social.chatLink ?? '');
  const [invalid, setInvalid] = useState(false);

  // Saved as soon as it holds a Signal link, also when pasted with Signal's sentence around it:
  // waiting for the field to lose focus lost the link on phones.
  const changeLink = (value: string) => {
    const found = findChatLink(value);
    setLink(found ?? value);
    if (found) {
      setInvalid(false);
      actions.setSocial({ chatLink: found });
    } else if (value.trim() === '') actions.setSocial({ chatLink: null });
  };
  const commitLink = () => setInvalid(link.trim() !== '' && !findChatLink(link));

  return (
    <Section title={t('social.panel.title')} description={t('social.panel.about')}>
      <Field label={t('social.sheet.name')}>
        {(control) => (
          <Input
            {...control}
            maxLength={30}
            value={social.displayName}
            onChange={(event) => actions.setSocial({ displayName: event.target.value })}
          />
        )}
      </Field>
      <Segmented
        legend={t('social.panel.mode')}
        showLegend
        value={social.shareMode}
        onChange={(shareMode) => actions.setSocial({ shareMode })}
        options={[
          { value: 'share', label: t('social.panel.modeShare') },
          { value: 'chat', label: t('social.panel.modeChat') },
        ]}
      />
      {social.shareMode === 'chat' && (
        <Field
          label={t('social.panel.link')}
          hint={invalid ? t('social.panel.linkInvalid') : t('social.panel.linkHint')}
        >
          {(control) => (
            <Input
              {...control}
              type="url"
              inputMode="url"
              aria-invalid={invalid}
              value={link}
              onChange={(event) => changeLink(event.target.value)}
              onBlur={commitLink}
            />
          )}
        </Field>
      )}
    </Section>
  );
}

import { useTranslation } from 'react-i18next';

import { Muted } from '@/components/Layout';
import { Section } from '@/components/Section';

/** Privacy, medical disclaimer and the credits the licences ask for. */
export function InfoPanel() {
  const { t } = useTranslation();
  return (
    <Section title={t('settings.info.title')}>
      <Muted small>{t('settings.info.privacy')}</Muted>
      <Muted small>{t('onboarding.disclaimer')}</Muted>
      <Muted small>{t('settings.info.medical')}</Muted>
      <Muted small>{t('settings.info.credits')}:</Muted>
      <ul>
        <li>{t('settings.info.homebody')}</li>
        <li>{t('settings.info.exercises')}</li>
        <li>
          {t('settings.info.compendium')}{' '}
          <a href="https://pacompendium.com" target="_blank" rel="noreferrer">
            {t('settings.info.compendiumSite')}
          </a>
        </li>
      </ul>
    </Section>
  );
}

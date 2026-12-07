import { useTranslation } from 'react-i18next';

import { Muted, Page } from '@/components/Layout';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { useAppStore } from '@/store';

import { BackupPanel } from './BackupPanel';
import { InfoPanel } from './InfoPanel';
import { ResetPanel } from './ResetPanel';
import { WorkoutPanel } from './WorkoutPanel';

export function SettingsScreen() {
  const { t } = useTranslation();
  const storage = useAppStore((store) => store.storage);
  return (
    <Page>
      <ScreenTitle title={t('nav.settings')} />
      <WorkoutPanel />
      <Section title={t('settings.appearance')}>
        <ThemeSwitch />
      </Section>
      <BackupPanel />
      <ResetPanel />
      <InfoPanel />
      <Muted small>
        {storage === 'indexeddb' && `${t('shell.savedLocally')}. `}
        {t('settings.about')}
      </Muted>
    </Page>
  );
}

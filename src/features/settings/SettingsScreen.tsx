import { useTranslation } from 'react-i18next';

import { Muted, Page } from '@/components/Layout';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { useAppStore } from '@/store';

import { BackupPanel } from './BackupPanel';
import { EquipmentPanel } from './EquipmentPanel';
import { ExcludedPanel } from './ExcludedPanel';
import { InfoPanel } from './InfoPanel';
import { LoadScalePanel } from './LoadScalePanel';
import { PairPanel } from './PairPanel';
import { ProfilePanel } from './ProfilePanel';
import { ResetPanel } from './ResetPanel';
import { SchedulePanel } from './SchedulePanel';
import { SocialPanel } from './SocialPanel';
import { WorkoutPanel } from './WorkoutPanel';

export function SettingsScreen() {
  const { t } = useTranslation();
  const storage = useAppStore((store) => store.storage);
  return (
    <Page>
      <ScreenTitle title={t('nav.settings')} intro={t('settings.intro')} />
      <ProfilePanel />
      <LoadScalePanel />
      <SchedulePanel />
      <EquipmentPanel />
      <ExcludedPanel />
      <SocialPanel />
      <WorkoutPanel />
      <PairPanel />
      <BackupPanel />
      <ResetPanel />
      <InfoPanel />
      <Section title={t('settings.appearance')}>
        <ThemeSwitch />
      </Section>
      <Muted small>
        {storage === 'indexeddb' && `${t('shell.savedLocally')}. `}
        {t('settings.about')}
      </Muted>
    </Page>
  );
}

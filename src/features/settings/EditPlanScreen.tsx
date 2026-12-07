import { useTranslation } from 'react-i18next';

import { BackLink } from '@/components/BackLink';
import { Page } from '@/components/Layout';
import { ScreenTitle } from '@/components/ScreenTitle';

import { EquipmentPanel } from './EquipmentPanel';
import { ExcludedPanel } from './ExcludedPanel';
import { SchedulePanel } from './SchedulePanel';

/** "Modifica piano": calendar (with the pair days), length of a session, equipment, excluded exercises. */
export function EditPlanScreen() {
  const { t } = useTranslation();
  return (
    <Page>
      <BackLink />
      <ScreenTitle title={t('plan.edit.title')} intro={t('settings.intro')} />
      <SchedulePanel />
      <EquipmentPanel />
      <ExcludedPanel />
    </Page>
  );
}

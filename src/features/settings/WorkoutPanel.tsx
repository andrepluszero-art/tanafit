import { useTranslation } from 'react-i18next';

import { Section } from '@/components/Section';
import { Segmented } from '@/components/Segmented';
import { useKeepAliveSetting } from '@/lib/keepAlive';
import { useWorkoutThemeSetting } from '@/lib/workoutTheme';

/** Choices that only matter during the guided workout. */
export function WorkoutPanel() {
  const { t } = useTranslation();
  const [keepAlive, setKeepAlive] = useKeepAliveSetting();
  const [theme, setTheme] = useWorkoutThemeSetting();
  return (
    <Section title={t('settings.workout.title')}>
      <Segmented
        legend={t('settings.workout.theme')}
        showLegend
        value={theme}
        onChange={setTheme}
        options={[
          { value: 'app', label: t('settings.workout.themeApp') },
          { value: 'dark', label: t('settings.workout.themeDark') },
        ]}
      />
      <Segmented
        legend={t('settings.workout.keepAlive')}
        showLegend
        value={keepAlive}
        onChange={setKeepAlive}
        options={[
          { value: false, label: t('settings.workout.off') },
          { value: true, label: t('settings.workout.on') },
        ]}
      />
      <p>{t('settings.workout.keepAliveHint')}</p>
    </Section>
  );
}

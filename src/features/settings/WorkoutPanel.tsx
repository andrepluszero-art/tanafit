import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Row } from '@/components/Layout';
import { Section } from '@/components/Section';
import { Segmented } from '@/components/Segmented';
import { Select } from '@/components/Select';
import { VOICE_TAGS } from '@/features/workout/useVoice';
import { toLocale } from '@/i18n/locale';
import { useKeepAliveSetting } from '@/lib/keepAlive';
import {
  getVoicePref,
  getVoices,
  isVoiceAvailable,
  onVoicesChanged,
  setVoicePref,
  speak,
  voicesFor,
} from '@/lib/voice';
import { useWorkoutThemeSetting } from '@/lib/workoutTheme';

/** Choices that only matter during the guided workout. */
export function WorkoutPanel() {
  const { t } = useTranslation();
  const [keepAlive, setKeepAlive] = useKeepAliveSetting();
  const [theme, setTheme] = useWorkoutThemeSetting();
  return (
    <Section title={t('settings.workout.title')}>
      {isVoiceAvailable() && <VoiceChoice />}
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

/** Which installed voice speaks the workout, with a sample; the automatic choice is the best one. */
function VoiceChoice() {
  const { t, i18n } = useTranslation();
  const lang = VOICE_TAGS[toLocale(i18n.language)];
  const [voices, setVoices] = useState(() => voicesFor(getVoices(), lang));
  const [chosen, setChosen] = useState(() => getVoicePref() ?? '');
  // The browser can list its voices only after a while.
  useEffect(() => {
    const update = () => setVoices(voicesFor(getVoices(), lang));
    update();
    return onVoicesChanged(update);
  }, [lang]);

  return (
    <Field label={t('settings.workout.voice')} hint={t('settings.workout.voiceHint')}>
      {(control) => (
        <Row gap={2}>
          <Select
            {...control}
            value={voices.some((voice) => voice.voiceURI === chosen) ? chosen : ''}
            onChange={(uri) => {
              setChosen(uri);
              setVoicePref(uri === '' ? null : uri);
            }}
            options={[
              { value: '', label: t('settings.workout.voiceAuto') },
              ...voices.map((voice) => ({ value: voice.voiceURI, label: voice.name })),
            ]}
          />
          <Button onClick={() => speak(t('settings.workout.voiceSample'), { lang })}>
            {t('settings.workout.voiceTry')}
          </Button>
        </Row>
      )}
    </Field>
  );
}

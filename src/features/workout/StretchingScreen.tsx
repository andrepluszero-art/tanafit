import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { buildStretchOnly } from '@/engine';
import { navigate } from '@/lib/router';
import { useWorkoutTheme } from '@/lib/workoutTheme';

import { GuidedSteps } from './GuidedSteps';
import styles from './Workout.module.css';

const STEPS = buildStretchOnly();
const MINUTES = Math.round(STEPS.reduce((sum, step) => sum + step.seconds, 0) / 60);

/**
 * Guided stretching for rest days (and for who cannot train yet): intro, the moves and the
 * stretches one after the other, and a closing screen. Nothing is saved.
 */
export function StretchingScreen() {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<'intro' | 'run' | 'done'>('intro');
  useWorkoutTheme();
  const toPlan = () => navigate({ name: 'plan' });

  if (phase === 'run') {
    return (
      <GuidedSteps
        steps={STEPS}
        onDone={() => setPhase('done')}
        onSkip={toPlan}
        skipLabel={t('stretching.exit')}
      />
    );
  }

  return (
    <div className={styles.screen}>
      {phase === 'intro' ? (
        <>
          <h1 className={styles.name}>{t('stretching.title')}</h1>
          <p className={styles.dose}>{t('stretching.intro', { minutes: MINUTES })}</p>
          <p className={styles.notice} role="note">
            {t('stretching.stop')}
          </p>
          <div className={styles.grow} />
          <Button variant="primary" className={styles.main} onClick={() => setPhase('run')}>
            {t('stretching.start')}
          </Button>
          <Button variant="ghost" onClick={toPlan}>
            {t('stretching.exit')}
          </Button>
        </>
      ) : (
        <>
          <h1 className={styles.name}>{t('stretching.doneTitle')}</h1>
          <p className={styles.dose}>{t('stretching.doneBody')}</p>
          <div className={styles.grow} />
          <Button variant="primary" className={styles.main} onClick={toPlan}>
            {t('stretching.back')}
          </Button>
        </>
      )}
    </div>
  );
}

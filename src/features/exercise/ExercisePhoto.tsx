import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Icon } from '@/components/Icon';
import { type Exercise, exercisePhotoUrl } from '@/data';
import type { Stretch } from '@/data/stretches';
import { cx } from '@/lib/cx';

import styles from './ExercisePhoto.module.css';
import { ExerciseViewer } from './ExerciseViewer';
import { useExerciseText } from './useExerciseText';

type Props = {
  /** An exercise, or a warm-up move or stretch: they share the photo folders. */
  exercise: Exercise | Stretch;
  /** A still thumbnail of the start position instead of the animation. */
  still?: boolean;
  /** Bigger overlays, readable at 1-2 m during the guided workout. */
  large?: boolean;
  className?: string;
};

/**
 * The photos of an exercise, cross-fading between the start and the end
 * position. Pressing it opens the full-screen viewer.
 */
export function ExercisePhoto({ exercise, still = false, large = false, className }: Props) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={cx(styles.photo, still && styles.still, large && styles.large, className)}
        aria-label={t('exercise.photo.open', { name: text.name(exercise) })}
        onClick={() => setOpen(true)}
      >
        <img
          className={styles.frame}
          src={exercisePhotoUrl(exercise.id, 0)}
          alt=""
          loading="lazy"
        />
        {!still && (
          <>
            <img
              className={cx(styles.frame, styles.end)}
              src={exercisePhotoUrl(exercise.id, 1)}
              alt=""
              loading="lazy"
            />
            <span className={styles.pill} aria-hidden="true">
              <span className={cx(styles.dot, styles.startDot)} />
              {t('exercise.photo.start')}
              <span className={cx(styles.dot, styles.endDot)} />
              {t('exercise.photo.end')}
            </span>
            <span className={styles.zoom} aria-hidden="true">
              <Icon name="expand" />
            </span>
          </>
        )}
      </button>
      {open && <ExerciseViewer exercise={exercise} onClose={() => setOpen(false)} />}
    </>
  );
}

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Icon } from '@/components/Icon';
import { type Exercise, exercisePhotoUrl, hasPhoto, holdFrame, holdPhotoMode } from '@/data';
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
 * position. A static hold (plank, static stretch) shows one "Position" photo,
 * or two views of it. Pressing it opens the full-screen viewer.
 */
export function ExercisePhoto({ exercise, still = false, large = false, className }: Props) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const [open, setOpen] = useState(false);
  const hold = holdPhotoMode(exercise.id);
  const single = hold === 'single' || hold === 'singleEnd';
  const firstFrame = hold ? holdFrame(hold) : 0;

  // No photo (only the explanation): nothing is drawn, no empty frame.
  if (!hasPhoto(exercise.id)) return null;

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
          src={exercisePhotoUrl(exercise.id, firstFrame)}
          alt=""
          loading="lazy"
        />
        {!still && (
          <>
            {!single && (
              <img
                className={cx(styles.frame, styles.end)}
                src={exercisePhotoUrl(exercise.id, 1)}
                alt=""
                loading="lazy"
              />
            )}
            <span className={styles.pill} aria-hidden="true">
              {single ? (
                t('exercise.photo.position')
              ) : (
                <>
                  <span className={cx(styles.dot, styles.startDot)} />
                  {t(hold ? 'exercise.photo.position' : 'exercise.photo.start')}
                  <span className={cx(styles.dot, styles.endDot)} />
                  {t(hold ? 'exercise.photo.otherView' : 'exercise.photo.end')}
                </>
              )}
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

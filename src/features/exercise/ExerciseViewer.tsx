import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Dialog } from '@/components/Dialog';
import { type Exercise, exercisePhotoUrl, hasPhoto, holdFrame, holdPhotoMode } from '@/data';
import type { Stretch } from '@/data/stretches';

import styles from './ExerciseViewer.module.css';
import { useExerciseText } from './useExerciseText';

/** How long each frame stays on screen while the viewer animates, in milliseconds. */
const VIEWER_FRAME_MS = 1100;

type Frame = 0 | 1;

/**
 * Full-screen photos of an exercise next to its technique: animate, or hold
 * the start or end position. The steps stay put while the photos move.
 */
export function ExerciseViewer({
  exercise,
  onClose,
}: {
  exercise: Exercise | Stretch;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const techniqueId = useId();
  // Static holds: one "Position" photo, or two views of it with "Other view".
  const holdMode = holdPhotoMode(exercise.id);
  const single = holdMode === 'single' || holdMode === 'singleEnd';
  const [frame, setFrame] = useState<Frame>(0);
  const [playing, setPlaying] = useState(
    () => !single && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const shown: Frame = holdMode && single ? holdFrame(holdMode) : frame;
  const labelKeys = holdMode
    ? (['exercise.photo.position', 'exercise.photo.otherView'] as const)
    : (['exercise.photo.start', 'exercise.photo.end'] as const);
  const altKeys = holdMode
    ? (['exercise.photo.positionAlt', 'exercise.photo.otherViewAlt'] as const)
    : (['exercise.photo.startAlt', 'exercise.photo.endAlt'] as const);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setFrame((f) => (f === 0 ? 1 : 0)), VIEWER_FRAME_MS);
    return () => clearInterval(timer);
  }, [playing]);

  const hold = (next: Frame) => {
    setPlaying(false);
    setFrame(next);
  };
  const flip = () => hold(frame === 0 ? 1 : 0);

  useEffect(() => {
    if (single) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      setPlaying(false);
      setFrame((f) => (f === 0 ? 1 : 0));
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [single]);

  const steps = text.instructions(exercise);
  const photo = hasPhoto(exercise.id);

  return (
    <Dialog title={text.name(exercise)} onClose={onClose}>
      <div className={styles.layout}>
        {photo && (
          <div className={styles.media}>
            {/* The image is a convenience target; the buttons below do the same for keyboards. */}
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events */}
            <div className={styles.stage} onClick={single ? undefined : flip}>
              <img
                className={styles.image}
                src={exercisePhotoUrl(exercise.id, shown)}
                alt={t(altKeys[single ? 0 : shown])}
              />
            </div>
            {single ? (
              <p className={styles.caption}>{t('exercise.photo.position')}</p>
            ) : (
              <div className={styles.controls}>
                <button
                  type="button"
                  className={styles.control}
                  aria-pressed={!playing && frame === 0}
                  onClick={() => hold(0)}
                >
                  {t(labelKeys[0])}
                </button>
                <button
                  type="button"
                  className={styles.control}
                  aria-pressed={!playing && frame === 1}
                  onClick={() => hold(1)}
                >
                  {t(labelKeys[1])}
                </button>
                <button
                  type="button"
                  className={styles.control}
                  aria-pressed={playing}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {t(playing ? 'exercise.photo.pause' : 'exercise.photo.play')}
                </button>
              </div>
            )}
          </div>
        )}
        {/* Focusable so that a keyboard can scroll the steps. */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <section className={styles.technique} aria-labelledby={techniqueId} tabIndex={0}>
          <h3 id={techniqueId}>{t('exercise.instructions')}</h3>
          <ol className={styles.steps} lang={steps.lang}>
            {steps.items.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </section>
      </div>
    </Dialog>
  );
}

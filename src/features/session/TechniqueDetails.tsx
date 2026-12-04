import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Disclosure } from '@/components/Disclosure';
import { Muted, Row, Stack } from '@/components/Layout';
import type { Exercise } from '@/data';
import { type LoadedItem, type LoadedSession, slotAlternatives, swapAudience } from '@/engine';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { useToday } from '@/lib/useToday';
import { actions, CATALOG, useAppStore } from '@/store';

import styles from './TechniqueDetails.module.css';

/** Step-by-step technique, manual replacement and the option to exclude the exercise. */
export function TechniqueDetails({
  exercise,
  item,
  session,
}: {
  exercise: Exercise;
  item: LoadedItem;
  session: LoadedSession;
}) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const equipment = useAppStore((store) => store.state.equipment);
  const excluded = useAppStore((store) => store.state.excluded);
  const swapped = useAppStore((store) => item.key in store.state.swaps);
  const profile = useAppStore((store) => store.state.profile);
  // An easier variant chosen after 0 reps is still running: its original can be brought back.
  const today = useToday();
  const sessionDone = useAppStore((store) => !!store.state.done[session.id]);
  const laterDone = useAppStore((store) =>
    Object.keys(store.state.done).some((id) => id >= session.id),
  );
  // Only for a session not done yet and not in the past: undoing rewrites the logs from it on.
  const canUndo = !sessionDone && !laterDone && session.id >= today;
  const easierSwap = useAppStore((store) =>
    canUndo
      ? store.state.easierSwaps?.find(
          (w) => w.easierId === item.exerciseId && w.until === undefined && w.from <= session.id,
        )
      : undefined,
  );
  const original = easierSwap && CATALOG.byId.get(easierSwap.exerciseId);

  const steps = text.instructions(exercise);
  const alternatives = slotAlternatives(
    item,
    { equipment, excluded },
    CATALOG,
    swapAudience(profile, item.pattern),
    session,
  );

  return (
    <Disclosure summary={t('session.swap.details')}>
      <ol className={styles.steps} lang={steps.lang}>
        {steps.items.map((step, index) => (
          <li key={index}>{step}</li>
        ))}
      </ol>
      <Muted small>{t('exercise.source', { name: exercise.name.en })}</Muted>

      {easierSwap && original && (
        <Stack gap={2}>
          <Row>
            <Button
              size="sm"
              onClick={() => actions.undoEasierSwap(session.id, easierSwap.exerciseId)}
            >
              {t('session.swap.undoEasier', { name: text.name(original) })}
            </Button>
          </Row>
          <Muted small>{t('session.swap.undoEasierHint')}</Muted>
        </Stack>
      )}

      {alternatives.length > 1 && (
        <Stack gap={2} role="group" aria-label={t('session.swap.choose')}>
          <Muted small as="span">
            {t('session.swap.choose')}
          </Muted>
          <Row>
            {alternatives.map((alternative) => (
              <Button
                key={alternative.id}
                size="sm"
                variant={alternative.id === exercise.id ? 'primary' : 'default'}
                aria-pressed={alternative.id === exercise.id}
                onClick={() => actions.swapExercise(item.key, alternative.id)}
              >
                {text.name(alternative)}
              </Button>
            ))}
            {swapped && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => actions.swapExercise(item.key, null)}
              >
                {t('session.swap.auto')}
              </Button>
            )}
          </Row>
        </Stack>
      )}

      <Stack gap={2}>
        <Row>
          <Button size="sm" variant="danger" onClick={() => actions.excludeExercise(exercise.id)}>
            {t('session.swap.exclude')}
          </Button>
        </Row>
        <Muted small>{t('session.swap.excludeHint')}</Muted>
      </Stack>
    </Disclosure>
  );
}

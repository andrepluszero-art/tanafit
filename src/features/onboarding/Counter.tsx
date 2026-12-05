import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { usePressRepeat } from '@/lib/usePressRepeat';

import styles from './Onboarding.module.css';

type Props = { value: number; min?: number; max: number; onChange: (value: number) => void };

/**
 * A big number with − and +, kept between `min` and `max`. Holding a button repeats it, slowly and
 * then faster; a tap or a key press is one step.
 */
export function Counter({ value, min = 0, max, onChange }: Props) {
  const { t } = useTranslation();
  // The latest value, also between two renders of a fast repeat.
  const current = useRef(value);
  useLayoutEffect(() => {
    current.current = value;
  }, [value]);

  const move = (delta: number) => () => {
    const next = Math.min(max, Math.max(min, current.current + delta));
    if (next === current.current) return false;
    current.current = next;
    onChange(next);
    return true;
  };
  const less = usePressRepeat(move(-1));
  const more = usePressRepeat(move(1));

  return (
    <div className={styles.counter}>
      <Button aria-label={t('onboarding.test.minus')} disabled={value <= min} {...less}>
        −
      </Button>
      <output className={styles.value} aria-live="polite">
        {value}
      </output>
      <Button aria-label={t('onboarding.test.plus')} disabled={value >= max} {...more}>
        +
      </Button>
    </div>
  );
}

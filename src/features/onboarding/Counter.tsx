import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';

import styles from './Onboarding.module.css';

type Props = { value: number; min?: number; max: number; onChange: (value: number) => void };

/** A big number with − and +, kept between `min` and `max`. */
export function Counter({ value, min = 0, max, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <div className={styles.counter}>
      <Button
        aria-label={t('onboarding.test.minus')}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </Button>
      <output className={styles.value} aria-live="polite">
        {value}
      </output>
      <Button
        aria-label={t('onboarding.test.plus')}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </Button>
    </div>
  );
}

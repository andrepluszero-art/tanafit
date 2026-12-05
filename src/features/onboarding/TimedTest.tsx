import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Stack } from '@/components/Layout';
import { LeadIn } from '@/features/workout/LeadIn';
import { useVoice } from '@/features/workout/useVoice';
import { beep } from '@/lib/beep';
import { useCountdown } from '@/lib/useCountdown';

import { Counter } from './Counter';
import styles from './Onboarding.module.css';

type Props = {
  seconds: number;
  /** `fixed`: count what you do before the time ends. `hold`: Stop when the form slips; the value is the time held. */
  mode: 'fixed' | 'hold';
  max: number;
  onConfirm: (value: number) => void;
};

/** A timed test: "3, 2, 1, go" first, then the countdown with a beep at 3-2-1 and at zero, then the same +/- input as the others. */
export function TimedTest({ seconds, mode, max, onConfirm }: Props) {
  const { t } = useTranslation();
  const { remaining, running, start, stop } = useCountdown(seconds);
  const { say } = useVoice();
  const [leading, setLeading] = useState(false);
  const [started, setStarted] = useState(false);
  const begin = useCallback(() => {
    start();
    setLeading(false);
    setStarted(true);
  }, [start]);
  const cancelLead = useCallback(() => setLeading(false), []);
  // Seconds held when Stop was pressed; null while the countdown runs or ran out.
  const [stoppedAt, setStoppedAt] = useState<number | null>(null);
  const [edited, setEdited] = useState<number | null>(null);

  const entering = started && (stoppedAt !== null || remaining === 0);

  useEffect(() => {
    if (!started || stoppedAt !== null) return;
    if (remaining > 0 && remaining <= 3) beep('tick');
    if (remaining === 0) beep('end');
  }, [started, stoppedAt, remaining]);

  if (entering) {
    const value = edited ?? stoppedAt ?? (mode === 'hold' ? seconds : 0);
    return (
      <Stack gap={4}>
        <Counter value={value} max={max} onChange={setEdited} />
        <Button variant="primary" block onClick={() => onConfirm(value)}>
          {t('onboarding.next')}
        </Button>
      </Stack>
    );
  }

  return (
    <Stack gap={4}>
      {leading && <LeadIn say={say} onDone={begin} onCancel={cancelLead} />}
      <output className={styles.value} aria-live="off">
        {remaining}
      </output>
      <span role="status">{running && t('onboarding.test.remaining', { count: remaining })}</span>
      {!started ? (
        <Button variant="primary" block onClick={() => setLeading(true)}>
          {t('onboarding.test.start')}
        </Button>
      ) : (
        mode === 'hold' && (
          <Button
            variant="primary"
            block
            onClick={() => {
              setStoppedAt(Math.min(max, seconds - remaining));
              stop();
            }}
          >
            {t('onboarding.test.stop')}
          </Button>
        )
      )}
    </Stack>
  );
}

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Muted, Stack } from '@/components/Layout';
import { Segmented } from '@/components/Segmented';
import { bestPushAttempt, type FitnessTestResult, type PushVariant, type Sex } from '@/engine';

import type { TestKind } from './constants';
import { Counter } from './Counter';
import styles from './Onboarding.module.css';
import { TimedTest } from './TimedTest';

type PushAttempt = NonNullable<FitnessTestResult['push']>;
type PlankResult = NonNullable<FitnessTestResult['plank']>;
type PullResult = NonNullable<FitnessTestResult['pull']>;
export type TestValue = PushAttempt | PlankResult | PullResult | number | null;

// Upper limits of the counters. Push-ups 30, bridge 20 and plank 60 s come from the spec (§6.2);
// the chair stand has none in the spec: stima (spec v2 §6.2).
// Pull-ups and inverted rows: 30 like the push-ups, stima (spec v2 §6.2).
const MAX = { push: 30, pull: 30, chair: 40, bridge: 20, plank: 60 } as const;
const CHAIR_SECONDS = 30; // 30-s Chair Stand, Rikli & Jones
// stima (spec v2 §6.3): from 20 push-ups on the wall we propose the knees
const WALL_RETRY_FROM = 20;

const PUSH_VARIANTS: readonly PushVariant[] = ['wall', 'knees', 'floor'];

function PushTest({ sex, onResult }: { sex: Sex; onResult: (value: PushAttempt) => void }) {
  const { t } = useTranslation();
  // The wall is the gentlest start: whoever can do more is invited to try the knees.
  const [variant, setVariant] = useState<PushVariant>('wall');
  const [reps, setReps] = useState(0);
  const [first, setFirst] = useState<PushAttempt | null>(null);
  const [retry, setRetry] = useState<'zero' | 'high' | null>(null);

  const finish = () => {
    const attempt = { variant, reps };
    onResult(first ? bestPushAttempt(first, attempt, sex) : attempt);
  };

  const confirm = () => {
    if (first === null && variant === 'floor' && reps === 0) setRetry('zero');
    else if (first === null && variant === 'wall' && reps >= WALL_RETRY_FROM) setRetry('high');
    else finish();
  };

  if (retry) {
    return (
      <Stack gap={4}>
        <Banner tone="info" role="status">
          {t(
            retry === 'zero' ? 'onboarding.test.push.retryZero' : 'onboarding.test.push.retryHigh',
          )}
        </Banner>
        <Button
          variant="primary"
          block
          onClick={() => {
            setFirst({ variant, reps });
            setVariant('knees');
            setReps(0);
            setRetry(null);
          }}
        >
          {t('onboarding.test.push.retry')}
        </Button>
        <Button block onClick={finish}>
          {t('onboarding.test.push.keep')}
        </Button>
      </Stack>
    );
  }

  return (
    <Stack gap={4}>
      <Segmented
        legend={t('onboarding.test.push.variant')}
        showLegend
        value={variant}
        onChange={setVariant}
        options={PUSH_VARIANTS.map((value) => ({
          value,
          label: t(`onboarding.test.push.${value}`),
        }))}
      />
      <Counter value={reps} max={MAX.push} onChange={setReps} />
      <Button variant="primary" block onClick={confirm}>
        {t('onboarding.next')}
      </Button>
    </Stack>
  );
}

function PlankTest({ onResult }: { onResult: (value: PlankResult) => void }) {
  const { t } = useTranslation();
  // On the knees is the gentle start; the plank never gives L2 there.
  const [variant, setVariant] = useState<PlankResult['variant']>('knees');
  return (
    <Stack gap={4}>
      <Segmented
        legend={t('onboarding.test.plank.variant')}
        showLegend
        value={variant}
        onChange={setVariant}
        options={(['knees', 'floor'] as const).map((value) => ({
          value,
          label: t(`onboarding.test.plank.${value}`),
        }))}
      />
      <TimedTest
        seconds={MAX.plank}
        mode="hold"
        max={MAX.plank}
        onConfirm={(seconds) => onResult({ variant, seconds })}
      />
    </Stack>
  );
}

/** Pull-ups first; with none, inverted rows (0 there too is an answer: level 0). */
function PullTest({
  phase,
  onPhase,
  onResult,
}: {
  phase: PullResult['variant'];
  onPhase: (phase: PullResult['variant']) => void;
  onResult: (value: PullResult) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(0);
  const confirm = () => {
    if (phase === 'pullup' && value === 0) {
      onPhase('row');
      return;
    }
    onResult({ variant: phase, reps: value });
  };
  return (
    <Stack gap={4}>
      <Counter value={value} max={MAX.pull} onChange={setValue} />
      <Button variant="primary" block onClick={confirm}>
        {t('onboarding.next')}
      </Button>
    </Stack>
  );
}

function CountTest({ max, onResult }: { max: number; onResult: (value: number) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(0);
  return (
    <Stack gap={4}>
      <Counter value={value} max={max} onChange={setValue} />
      <Button variant="primary" block onClick={() => onResult(value)}>
        {t('onboarding.next')}
      </Button>
    </Stack>
  );
}

type Props = {
  kind: TestKind;
  sex: Sex;
  /** Called with the measured value; `null` when the test is skipped. */
  onResult: (value: TestValue) => void;
};

/** One test per screen: two lines of explanation, the safety warning, the input and "Skip". */
export function TestStep({ kind, sex, onResult }: Props) {
  const { t } = useTranslation();
  const [pullPhase, setPullPhase] = useState<PullResult['variant']>('pullup');
  // The inverted-row question has its own title and explanation.
  const text = kind === 'pull' && pullPhase === 'row' ? 'pull.row' : kind;
  return (
    <Stack gap={4}>
      <h2>{t(`onboarding.test.${text}.title`)}</h2>
      <Muted>{t(`onboarding.test.${text}.explain`)}</Muted>
      <Banner tone="warning">{t('onboarding.test.warning')}</Banner>
      {kind === 'push' && <PushTest sex={sex} onResult={onResult} />}
      {kind === 'pull' && (
        <PullTest key={pullPhase} phase={pullPhase} onPhase={setPullPhase} onResult={onResult} />
      )}
      {kind === 'chair' && (
        <TimedTest seconds={CHAIR_SECONDS} mode="fixed" max={MAX.chair} onConfirm={onResult} />
      )}
      {kind === 'bridge' && <CountTest max={MAX.bridge} onResult={onResult} />}
      {kind === 'plank' && <PlankTest onResult={onResult} />}
      <div className={styles.actions}>
        <Button variant="ghost" onClick={() => onResult(null)}>
          {t('onboarding.test.skip')}
        </Button>
      </div>
    </Stack>
  );
}

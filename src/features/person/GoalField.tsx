import { useTranslation } from 'react-i18next';

import { Segmented } from '@/components/Segmented';
import type { Goal } from '@/engine';

const GOALS: readonly Goal[] = ['hypertrophy', 'strength', 'endurance'];

/** The choice of goal ("Aumento muscolare / Forza / Resistenza e definizione"), the same for everyone. */
export function GoalField({
  value,
  onChange,
  legend,
}: {
  value: Goal;
  onChange: (goal: Goal) => void;
  legend: string;
}) {
  const { t } = useTranslation();
  return (
    <Segmented
      legend={legend}
      showLegend
      value={value}
      onChange={onChange}
      options={GOALS.map((goal) => ({ value: goal, label: t(`goal.${goal}`) }))}
    />
  );
}

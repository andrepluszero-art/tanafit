import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAppStore } from '@/store';

import { ConsistencyPanel } from './ConsistencyPanel';

// Tests run on Wednesday 2026-10-14.
const workout = (date: string, id: string) => ({
  id,
  kind: 'cardio' as const,
  date,
  startedAt: Date.parse(`${date}T10:00:00`),
  minutes: 30,
  activity: 'run' as const,
  rpe: 5,
  kcal: 120,
});

describe('ConsistencyPanel', () => {
  it('shows nothing without workouts', () => {
    useAppStore.setState({ workouts: [] });
    const { container } = render(<ConsistencyPanel />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the streak and the calendar total', () => {
    useAppStore.setState({
      workouts: [workout('2026-10-06', 'c:1'), workout('2026-10-13', 'c:2')],
    });
    render(<ConsistencyPanel />);
    expect(screen.getByText('2 weeks')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: '2 workouts in the last 6 months' }),
    ).toBeInTheDocument();
  });
});

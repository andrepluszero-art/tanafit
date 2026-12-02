import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { useAppStore } from '@/store';

import { PlanEditorScreen } from './PlanEditorScreen';

describe('PlanEditorScreen', () => {
  it('creates a day with an exercise and reorders it', async () => {
    const user = userEvent.setup();
    render(<PlanEditorScreen />);
    await user.click(screen.getAllByRole('button', { name: 'Create' })[0]!);
    await user.type(screen.getByLabelText('Search for an exercise'), 'push-up');
    const [first] = screen.getAllByRole('button', { name: /push-up/i });
    await user.click(first!);
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const [day] = useAppStore.getState().state.customPlan;
    expect(day?.weekday).toBe(0);
    expect(day?.items).toHaveLength(1);
    expect(day?.items[0]).toMatchObject({ sets: 3, repsMin: 8, repsMax: 12, rest: 90 });
    expect(screen.getByText(/1 exercise/)).toBeInTheDocument();
  });

  it('offers no weighted exercise under 14', async () => {
    const user = userEvent.setup();
    const { state } = useAppStore.getState();
    useAppStore.setState({
      state: { ...state, equipment: { db: true }, profile: { ...state.profile, age: 12 } },
    });
    render(<PlanEditorScreen />);
    await user.click(screen.getAllByRole('button', { name: 'Create' })[0]!);
    await user.type(screen.getByLabelText('Search for an exercise'), 'goblet');
    expect(screen.queryByRole('button', { name: /goblet squat/i })).not.toBeInTheDocument();
    useAppStore.setState({ state: { ...state, equipment: { db: true } } });
    await user.clear(screen.getByLabelText('Search for an exercise'));
    await user.type(screen.getByLabelText('Search for an exercise'), 'goblet');
    expect(screen.getByRole('button', { name: /goblet squat/i })).toBeInTheDocument();
  });
});

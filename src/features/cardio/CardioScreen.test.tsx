import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { CardioScreen } from './CardioScreen';

afterEach(() => vi.setSystemTime(new Date(2026, 9, 14, 12, 0)));

describe('CardioScreen', () => {
  it('times an exercise bike session and saves it with distance and effort', async () => {
    const user = userEvent.setup();
    render(<CardioScreen />);
    await user.click(screen.getByRole('radio', { name: 'Exercise bike' }));
    await user.click(screen.getByRole('button', { name: 'Start workout' }));
    expect(useAppStore.getState().state.active).toMatchObject({ kind: 'cardio', activity: 'bike' });

    vi.setSystemTime(Date.now() + 30 * 60_000);
    await user.click(screen.getByRole('button', { name: 'Finish workout' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Distance/), '3.5');
    await user.type(within(dialog).getByLabelText(/Perceived effort/), '6');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const [workout] = useAppStore.getState().workouts;
    expect(workout).toMatchObject({
      kind: 'cardio',
      activity: 'bike',
      km: 3.5,
      minutes: 30,
      rpe: 6,
      label: 'exercise bike',
    });
    expect(useAppStore.getState().state.active).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Saved: 30 min · 3.5 km · 8:34 min/km');
  });

  it('adds a session by hand, without a timer', async () => {
    const user = userEvent.setup();
    render(<CardioScreen />);
    await user.click(screen.getByRole('radio', { name: 'Running' }));
    await user.click(screen.getByText('Add one by hand'));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-10' } });
    await user.type(screen.getByLabelText('Duration (minutes)'), '25');
    await user.type(screen.getByLabelText(/Distance/), '4');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(useAppStore.getState().workouts[0]).toMatchObject({
      kind: 'cardio',
      activity: 'run',
      date: '2026-10-10',
      minutes: 25,
      km: 4,
    });
    expect(useAppStore.getState().state.active).toBeNull();
  });

  it('picks up a workout that was already running when the app was reopened', () => {
    useAppStore.setState({
      state: {
        ...useAppStore.getState().state,
        active: { kind: 'cardio', activity: 'run', startedAt: Date.now() - 125_000 },
      },
    });
    render(<CardioScreen />);
    expect(screen.getByRole('timer')).toHaveTextContent('2:05');
  });

  it('"Discard workout" asks first, then drops the running workout', async () => {
    const user = userEvent.setup();
    useAppStore.setState({
      state: {
        ...useAppStore.getState().state,
        active: { kind: 'cardio', activity: 'run', startedAt: Date.now() - 60_000 },
      },
    });
    render(<CardioScreen />);
    await user.click(screen.getByRole('button', { name: 'Discard workout' }));
    expect(screen.getByText('The workout in progress will be discarded.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(useAppStore.getState().state.active).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Discard workout' }));
    await user.click(screen.getByRole('button', { name: 'Discard the workout' }));
    expect(useAppStore.getState().state.active).toBeNull();
    expect(useAppStore.getState().workouts).toEqual([]);
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAppStore } from '@/store';

import { FinishDialog } from './FinishDialog';

const open = (startedAt: number) =>
  render(<FinishDialog startedAt={startedAt} onSave={() => undefined} onClose={() => undefined} />);

describe('FinishDialog', () => {
  it('proposes the elapsed minutes', () => {
    open(Date.now() - 45 * 60_000);
    expect(screen.getByLabelText('Duration (minutes)')).toHaveValue('45');
  });

  it('caps the proposal for a workout left open for days', () => {
    open(Date.now() - 3 * 24 * 60 * 60_000);
    expect(screen.getByLabelText('Duration (minutes)')).toHaveValue('600');
  });

  it('invites to update a weight older than 60 days, not one of 59', () => {
    const weightOn = (date: string) => {
      const { state } = useAppStore.getState();
      useAppStore.setState({ state: { ...state, bodyWeights: [{ date, kg: 80 }] } });
    };
    for (const [date, invited] of [
      ['2026-08-14', true],
      ['2026-08-16', false],
    ] as const) {
      weightOn(date); // 61 and 59 days before 2026-10-14
      const { unmount } = open(Date.now());
      expect(screen.queryByLabelText('Weight (kg)') !== null).toBe(invited);
      unmount();
    }
  });
});

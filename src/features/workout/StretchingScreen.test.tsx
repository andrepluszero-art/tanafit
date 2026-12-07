import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { navigate } from '@/lib/router';

import { StretchingScreen } from './StretchingScreen';

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => navigate({ name: 'stretching' }, { replace: true }));
afterEach(() => vi.useRealTimers());

describe('StretchingScreen', () => {
  it('opens with what it is and the advice to stop', () => {
    render(<StretchingScreen />);
    expect(screen.getByRole('heading', { name: 'Stretching only' })).toBeVisible();
    expect(
      screen.getByText(/^Stretching only, about \d+ minutes, for your rest days\.$/),
    ).toBeVisible();
    expect(
      screen.getByText(/Stop if you feel pain, dizziness or shortness of breath/),
    ).toBeVisible();
  });

  it('plays every step, then says it is done and goes back to the plan', () => {
    vi.useFakeTimers();
    render(<StretchingScreen />);
    click('Start');
    const total = Number(screen.getByText(/^1 of \d+$/).textContent?.split(' of ')[1]);
    expect(total).toBeGreaterThan(20);
    for (let i = 0; i < total; i++) {
      click("I'm ready"); // the preparation of every step: wait skipped, then 3, 2, 1
      act(() => void vi.advanceTimersByTime(3000));
      click('Next');
    }
    expect(screen.getByRole('heading', { name: 'Done!' })).toBeVisible();
    click('Back to the plan');
    expect(window.location.hash).toBe('#/plan');
  });

  it('can be left at any moment', () => {
    render(<StretchingScreen />);
    click('Start');
    click('Exit');
    expect(window.location.hash).toBe('#/plan');
  });
});

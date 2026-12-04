import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { navigate } from '@/lib/router';

import { StretchingScreen } from './StretchingScreen';

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => navigate({ name: 'stretching' }, { replace: true }));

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
    render(<StretchingScreen />);
    click('Start');
    const total = Number(screen.getByText(/^1 of \d+$/).textContent?.split(' of ')[1]);
    expect(total).toBeGreaterThan(20);
    for (let i = 0; i < total; i++) click('Next');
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

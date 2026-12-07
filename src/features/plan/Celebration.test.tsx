import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Celebration } from './Celebration';
import { requestCelebration } from './celebrationStore';

const mocks = vi.hoisted(() => ({
  speak: vi.fn(),
  cancel: vi.fn(),
  available: true,
  chime: vi.fn(),
}));
vi.mock('@/lib/voice', () => ({
  speak: mocks.speak,
  cancel: mocks.cancel,
  isVoiceAvailable: () => mocks.available,
}));
vi.mock('@/lib/beep', () => ({ chime: mocks.chime, beep: vi.fn() }));

const SOLO = [
  'Well done, keep it up!',
  'Workout complete: great job!',
  'Another workout in the books. Great!',
  'Consistency pays off: great job!',
  'Nice work today, see you at the next one!',
];
/** The live region is filled a moment after it appears. */
const settle = () => act(() => void vi.advanceTimersByTime(100));
const confetti = () => document.querySelectorAll('[class*="piece"]').length;

function reduceMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduce }) as never;
}

beforeEach(() => {
  localStorage.clear();
  mocks.speak.mockClear();
  mocks.cancel.mockClear();
  mocks.chime.mockClear();
  mocks.available = true;
  reduceMotion(false);
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('Celebration', () => {
  it('does nothing when "Done" was not tapped', () => {
    render(<Celebration />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(mocks.speak).not.toHaveBeenCalled();
  });

  it('shows confetti, plays the chime and says the phrase, once per workout', () => {
    requestCelebration('s:2026-10-19');
    const first = render(<Celebration />);
    settle();
    expect(screen.getByRole('status')).toHaveTextContent(SOLO[0]!);
    expect(confetti()).toBeGreaterThan(10);
    expect(mocks.chime).toHaveBeenCalledTimes(1);
    expect(mocks.speak).toHaveBeenCalledWith(SOLO[0], { lang: 'en-US' });
    first.unmount();

    // Reload or Back to the plan: nothing pending, nothing shown.
    render(<Celebration />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    // Even a new "Done" tap on the same workout does not repeat it.
    requestCelebration('s:2026-10-19');
    first.unmount();
    render(<Celebration />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('rotates the phrase from one workout to the next', () => {
    requestCelebration('s:a');
    const a = render(<Celebration />);
    settle();
    expect(screen.getByRole('status')).toHaveTextContent(SOLO[0]!);
    a.unmount();
    requestCelebration('s:b');
    render(<Celebration />);
    settle();
    expect(screen.getByRole('status')).toHaveTextContent(SOLO[1]!);
  });

  it('uses the plural phrases for a couple', () => {
    requestCelebration('s:2026-10-19', true);
    render(<Celebration />);
    settle();
    expect(screen.getByRole('status')).toHaveTextContent('Well done, keep it up, you two!');
  });

  it('with reduced motion shows the message and no confetti', () => {
    reduceMotion(true);
    requestCelebration('s:x');
    render(<Celebration />);
    expect(screen.getByRole('status')).toBeVisible();
    expect(confetti()).toBe(0);
  });

  it('makes no sound and says nothing when the voice is off', () => {
    mocks.available = false;
    requestCelebration('s:x');
    render(<Celebration />);
    expect(screen.getByRole('status')).toBeVisible();
    expect(mocks.chime).not.toHaveBeenCalled();
    expect(mocks.speak).not.toHaveBeenCalled();
  });

  it('closes with a tap', () => {
    requestCelebration('s:x');
    render(<Celebration />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('closes by itself after a few seconds, the confetti sooner', () => {
    requestCelebration('s:x');
    render(<Celebration />);
    act(() => void vi.advanceTimersByTime(2100));
    expect(confetti()).toBe(0);
    expect(screen.getByRole('status')).toBeVisible();
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('mounts the live region empty and fills it right after, so it gets announced', () => {
    requestCelebration('s:x');
    render(<Celebration />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    settle();
    expect(screen.getByRole('status')).toHaveTextContent(SOLO[0]!);
  });

  it('does not cut the spoken phrase when the card closes or goes away', () => {
    requestCelebration('s:x');
    const view = render(<Celebration />);
    act(() => void vi.advanceTimersByTime(3100));
    view.unmount();
    expect(mocks.speak).toHaveBeenCalledTimes(1);
    expect(mocks.cancel).not.toHaveBeenCalled();
  });

  it('keeps its timers when the plan redraws', () => {
    requestCelebration('s:x');
    const view = render(<Celebration />);
    act(() => void vi.advanceTimersByTime(2000));
    view.rerender(<Celebration />);
    act(() => void vi.advanceTimersByTime(1100));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

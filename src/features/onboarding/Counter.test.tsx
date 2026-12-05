import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Counter } from './Counter';

function Harness({ start = 5, max = 100 }: { start?: number; max?: number }) {
  const [value, setValue] = useState(start);
  return <Counter value={value} max={max} onChange={setValue} />;
}

const value = () => screen.getByRole('status').textContent;
const more = () => screen.getByRole('button', { name: 'One more' });
const less = () => screen.getByRole('button', { name: 'One less' });
/** Small advances, so that every timer is rendered as it would be on a phone. */
const advance = (ms: number) => {
  for (let i = 0; i < ms / 10; i++) act(() => void vi.advanceTimersByTime(10));
};

let vibrate: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  vibrate = vi.fn(() => true);
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'vibrate');
});

describe('Counter: press and hold', () => {
  it('counts one for a tap, not two', () => {
    render(<Harness />);
    fireEvent.pointerDown(more());
    fireEvent.pointerUp(more());
    fireEvent.click(more(), { detail: 1 });
    advance(1000);
    expect(value()).toBe('6');
  });

  it('repeats while held: after 400 ms, then every 150 ms, then every 80 ms', () => {
    render(<Harness />);
    fireEvent.pointerDown(more());
    expect(value()).toBe('6');
    advance(390);
    expect(value()).toBe('6');
    advance(20); // 410 ms
    expect(value()).toBe('7');
    advance(300); // 710 ms: steps at 550 and 700
    expect(value()).toBe('9');
    // 8 slow repeats in all (400 ... 1450 ms), then the fast ones
    advance(740); // 1450 ms
    const slow = Number(value());
    advance(800); // 10 fast steps
    expect(Number(value()) - slow).toBeGreaterThanOrEqual(9);
    fireEvent.pointerUp(more());
    const stopped = value();
    advance(1000);
    expect(value()).toBe(stopped);
  });

  it('vibrates lightly at every step', () => {
    render(<Harness />);
    fireEvent.pointerDown(more());
    advance(420);
    fireEvent.pointerUp(more());
    expect(vibrate).toHaveBeenCalledTimes(2);
    expect(vibrate).toHaveBeenCalledWith([10]);
  });

  it.each([
    ['pointercancel', () => fireEvent.pointerCancel(more())],
    ['pointerleave', () => fireEvent.pointerLeave(more())],
    ['window blur', () => act(() => void window.dispatchEvent(new Event('blur')))],
    [
      'page hidden',
      () => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        act(() => void document.dispatchEvent(new Event('visibilitychange')));
      },
    ],
  ])('stops on %s', (_name, stop) => {
    render(<Harness />);
    fireEvent.pointerDown(more());
    advance(420);
    expect(value()).toBe('7');
    stop();
    advance(2000);
    expect(value()).toBe('7');
    vi.restoreAllMocks();
  });

  it('stops at the limit and at zero', () => {
    render(<Harness start={2} max={4} />);
    fireEvent.pointerDown(more());
    advance(1000);
    expect(value()).toBe('4');
    expect(more()).toBeDisabled();
    fireEvent.pointerUp(more());
    fireEvent.pointerDown(less());
    advance(3000);
    expect(value()).toBe('0');
    fireEvent.pointerUp(less());
  });

  it('stops when the counter goes away', () => {
    const { unmount } = render(<Harness />);
    fireEvent.pointerDown(more());
    unmount();
    expect(() => advance(2000)).not.toThrow();
  });

  it('works from the keyboard, one step per press', () => {
    render(<Harness />);
    fireEvent.click(more()); // Enter or Space: a click with no pointer (detail 0)
    expect(value()).toBe('6');
    fireEvent.click(less());
    fireEvent.click(less());
    expect(value()).toBe('4');
  });

  it('blocks the long-press menu and the text selection', () => {
    render(<Harness />);
    const event = createEvent.contextMenu(more());
    fireEvent(more(), event);
    expect(event.defaultPrevented).toBe(true);
  });
});

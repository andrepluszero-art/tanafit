import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { beep } from '@/lib/beep';
import { cancel, speak } from '@/lib/voice';

import { LeadIn } from './LeadIn';
import { Hold } from './SetInput';

vi.mock('@/lib/beep', () => ({ beep: vi.fn() }));

const advance = (seconds: number) => {
  // one second at a time, so that every second is rendered
  for (let i = 0; i < seconds; i++) act(() => void vi.advanceTimersByTime(1000));
};

beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 9, 14, 12, 0) }));
afterEach(() => {
  vi.mocked(beep).mockClear();
  vi.useRealTimers();
});

describe('LeadIn', () => {
  it('shows 3, 2, 1, go and says each once, even when the parent re-renders', () => {
    const say = vi.fn<(text: string) => void>();
    const onDone = vi.fn();
    const { rerender } = render(<LeadIn say={say} onDone={onDone} onCancel={vi.fn()} />);
    expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
    // a re-render with new callbacks must not repeat anything
    rerender(<LeadIn say={say} onDone={onDone} onCancel={vi.fn()} />);
    advance(1);
    expect(screen.getByText('2', { selector: 'output' })).toBeVisible();
    advance(1);
    expect(screen.getByText('1', { selector: 'output' })).toBeVisible();
    advance(1);
    expect(say.mock.calls.map(([text]) => text)).toEqual(['3', '2', '1', 'Go']);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(vi.mocked(beep).mock.calls.map(([kind]) => kind)).toEqual([
      'tick',
      'tick',
      'tick',
      'end',
    ]);
  });

  it('shows the numbers with the voice off (no say) and does nothing after being cancelled', () => {
    const onDone = vi.fn();
    const onCancel = vi.fn();
    const { unmount } = render(<LeadIn onDone={onDone} onCancel={onCancel} />);
    expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
    advance(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    unmount();
    advance(5);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('LeadIn and the voice', () => {
  it('waits for the voice to finish what it is saying before counting', () => {
    class Utterance {
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    const heard: Utterance[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    vi.stubGlobal('speechSynthesis', {
      cancel: vi.fn(),
      speak: (u: Utterance) => void heard.push(u),
      getVoices: () => [],
    });
    speak('Plank. Set 1 of 2. 30 seconds.', { lang: 'en-US' });
    const say = vi.fn<(text: string) => void>();
    const onDone = vi.fn();
    render(<LeadIn say={say} onDone={onDone} onCancel={vi.fn()} />);
    advance(2);
    expect(say).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    act(() => heard[0]?.onend?.());
    advance(3);
    expect(say.mock.calls.map(([text]) => text)).toEqual(['3', '2', '1', 'Go']);
    expect(onDone).toHaveBeenCalledTimes(1);
    cancel();
    vi.unstubAllGlobals();
  });
});

describe('Hold', () => {
  it('starts only after the 3-2-1-go and can be cancelled before it', () => {
    const onDone = vi.fn();
    render(<Hold seconds={10} onDone={onDone} unit="seconds" />);
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    advance(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // back to the start button: nothing is running
    expect(screen.getByRole('button', { name: 'Go' })).toBeVisible();
    expect(screen.getByText('10', { selector: 'output' })).toBeVisible();
    advance(15);
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    advance(3);
    expect(screen.getByText('Go', { selector: 'output' })).toBeVisible();
    advance(4);
    expect(screen.getByText('6', { selector: 'output' })).toBeVisible();
    advance(7);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

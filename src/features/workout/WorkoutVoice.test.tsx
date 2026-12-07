import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { navigate } from '@/lib/router';
import { actions, useAppStore } from '@/store';

import { WorkoutScreen } from './WorkoutScreen';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), chime: vi.fn() }));

const FIRST = '2026-10-19';
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const advance = (seconds: number) => {
  // one second at a time, so that every second is rendered
  for (let i = 0; i < seconds; i++) act(() => void vi.advanceTimersByTime(1000));
};

class FakeUtterance {
  voice: unknown = null;
  lang = '';
  constructor(public text: string) {}
}

let events: string[];
const said = () => events.filter((e) => e.startsWith('speak:')).map((e) => e.slice(6));

function installSpeech() {
  events = [];
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', {
    cancel: () => events.push('cancel'),
    speak: (u: FakeUtterance) => events.push(`speak:${u.text}`),
    getVoices: () => [],
  });
}

function begin() {
  render(<WorkoutScreen sessionId={FIRST} />);
  click('Skip the warm-up');
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 9, 14, 12, 0) });
  navigate({ name: 'allenamento', sessionId: FIRST }, { replace: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) });
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('Workout voice', () => {
  it('tells the user to keep the screen on, before the start', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.getByText(/Keep the screen on/)).toBeVisible();
  });

  it('announces set, rest and next set in order, cutting off the previous one', () => {
    installSpeech();
    begin();
    expect(said()).toEqual(['Dumbbell Goblet Squat. Set 1 of 3. 6 reps.']);
    click('All done (6)');
    // Alternating sets: the short switch, and the next exercise is announced with the rest.
    expect(said()).toEqual([
      'Dumbbell Goblet Squat. Set 1 of 3. 6 reps.',
      'Rest 30 seconds. Next: Dumbbell Bench Press, set 1 of 2',
    ]);
    advance(20);
    expect(said().slice(2)).toEqual(['10 seconds']);
    advance(9);
    expect(said().slice(3)).toEqual(['3', '2', '1']);
    advance(1);
    expect(said().at(-1)).toMatch(/^Dumbbell Bench Press\. Set 1 of 2\. /);
    // every announcement cuts off the previous one
    expect(events.filter((e) => e === 'cancel')).toHaveLength(said().length);
    expect(events.at(-2)).toBe('cancel');
  });

  it('adds an encouragement to every second rest, never to the countdown numbers', () => {
    installSpeech();
    begin();
    click('All done (6)');
    click('Skip');
    click(/^All done/);
    expect(said().at(-1)).toMatch(
      /^[^.]+\. Rest \d+ seconds\. Next: Dumbbell Goblet Squat, set 2 of 3$/,
    );
    advance(110);
    expect(said().filter((s) => /^\d$/.test(s))).toEqual(['3', '2', '1']);
  });

  it('cuts off the announcement when the exercise changes', () => {
    installSpeech();
    begin();
    click('Next');
    expect(said().at(-1)).toMatch(/^Dumbbell Bench Press\. Set 1 of 2\./);
    expect(events.at(-2)).toBe('cancel');
  });

  it('announces the next set before the 3-2-1-go of a timed set, then the countdown', () => {
    installSpeech();
    begin();
    for (let i = 0; i < 5; i++) click('Next');
    expect(said().at(-1)).toMatch(/^Plank\. Set 1 of 2\. 30 seconds\./);
    click('Go');
    advance(3);
    expect(said().slice(-4)).toEqual(['3', '2', '1', 'Go']);
    advance(1);
    expect(screen.getByText('29', { selector: 'output' })).toBeVisible();
  });

  it('shows the 3-2-1 on screen with the voice off', () => {
    installSpeech();
    actions.setVoice(false);
    begin();
    for (let i = 0; i < 5; i++) click('Next');
    click('Go');
    expect(screen.getByRole('status', { name: 'Countdown' })).toHaveTextContent('3');
    advance(1);
    expect(screen.getByRole('status', { name: 'Countdown' })).toHaveTextContent('2');
    expect(events.filter((e) => e.startsWith('speak:'))).toEqual([]);
  });

  it('says nothing with the voice off, and the choice is kept', () => {
    installSpeech();
    actions.setVoice(false);
    begin();
    expect(screen.getByRole('button', { name: 'Voice: off' })).toBeVisible();
    click('All done (6)');
    advance(110);
    expect(events.filter((e) => e.startsWith('speak:'))).toEqual([]);
    click('Voice: off');
    expect(useAppStore.getState().state.voice).toBe(true);
    expect(screen.getByRole('button', { name: 'Voice: on' })).toBeVisible();
  });

  it('works without the speech API, with the switch disabled', () => {
    begin();
    expect(screen.getByRole('button', { name: 'Voice: off' })).toBeDisabled();
    expect(() => {
      click('All done (6)');
      advance(110);
    }).not.toThrow();
  });
});

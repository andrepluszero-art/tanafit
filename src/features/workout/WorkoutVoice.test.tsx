import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { navigate } from '@/lib/router';
import { cancel } from '@/lib/voice';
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
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

let events: string[];
const said = () => events.filter((e) => e.startsWith('speak:')).map((e) => e.slice(6));
/** What was cut off while it was still being said: the voice never finishes these. */
let cutOff: string[];
/** How long a phrase takes to say, in ms (as the real voice: about 14 characters a second). */
const lasts = (text: string) => (text.length / 14) * 1000;

/**
 * A voice that takes its time: phrases are said one after the other, `cancel` cuts what is being
 * said and drops what waits, and `onend` arrives when the phrase is over.
 */
function installSpeech({ withEnd = true } = {}) {
  events = [];
  cutOff = [];
  let queue: FakeUtterance[] = [];
  let current: FakeUtterance | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const next = () => {
    current = queue.shift() ?? null;
    if (!current) return;
    const utterance = current;
    timer = setTimeout(() => {
      current = null;
      if (withEnd) utterance.onend?.();
      next();
    }, lasts(utterance.text));
  };
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', {
    cancel: () => {
      events.push('cancel');
      if (current) cutOff.push(current.text);
      clearTimeout(timer);
      current = null;
      queue = [];
    },
    speak: (u: FakeUtterance) => {
      events.push(`speak:${u.text}`);
      queue.push(u);
      if (!current) next();
    },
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
  cancel();
  vi.unstubAllGlobals();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) });
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('Workout voice', () => {
  it('tells the user to keep the screen on, before the start', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.getByText(/Keep the screen on/)).toBeVisible();
  });

  it('announces set, rest and next set in order, each after the previous one', () => {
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
    expect(said().at(-1)).toMatch(/^Dumbbell Bench Press\. Set 1 of \d\. /);
    // every announcement waits for the previous one: nothing is cut off
    expect(cutOff).toEqual([]);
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
    expect(said().at(-1)).toMatch(/^Dumbbell Bench Press\. Set 1 of \d\./);
    expect(events.at(-2)).toBe('cancel');
  });

  it('announces the next set before the 3-2-1-go of a timed set, then the countdown', () => {
    installSpeech();
    begin();
    for (let i = 0; i < 5; i++) click('Next');
    expect(said().at(-1)).toMatch(/^Plank\. Set 1 of \d\. 30 seconds\./);
    click('Go');
    // the numbers wait for the end of the announcement
    for (let i = 0; i < 20 && said().at(-1) !== 'Go'; i++) advance(1);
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

  it('never cuts the announcement of the next set with the 3-2-1 of a timed set', () => {
    installSpeech();
    begin();
    for (let i = 0; i < 5; i++) click('Next');
    const announcement = said().at(-1) ?? '';
    expect(announcement).toMatch(/^Plank\. Set 1 of \d\./);
    cutOff = [];
    // "Go" while the voice is still reading the announcement
    click('Go');
    advance(2);
    expect(said().at(-1)).toBe(announcement);
    advance(30);
    expect(cutOff).not.toContain(announcement);
    expect(
      said().slice(said().indexOf(announcement) + 1, said().indexOf(announcement) + 5),
    ).toEqual(['3', '2', '1', 'Go']);
  });

  it('stretches a short rest until the voice has said what comes next, then counts 3-2-1', () => {
    installSpeech();
    begin();
    click('All done (6)');
    // shorten the rest to a single second
    click('15 seconds less');
    click('15 seconds less');
    const rest = said().find((text) => text.startsWith('Rest 30 seconds.')) ?? '';
    expect(rest).not.toBe('');
    advance(1);
    // the rest is not over while the voice is still on it
    expect(screen.getByRole('timer')).toBeVisible();
    advance(20);
    expect(cutOff).not.toContain(rest);
    expect(said().at(-1)).toMatch(/^Dumbbell Bench Press\. Set 1 of \d\. /);
  });

  it('gives time to change equipment between two exercises even with no rest left', () => {
    installSpeech();
    begin();
    click('All done (6)');
    click('Skip');
    // a long time passes: the first exercise of the pair has rested more than its planned rest
    advance(120);
    click(/^All done/);
    // another exercise comes next: at least 10 seconds, with the skip button still there
    expect(screen.getByRole('timer')).toHaveTextContent('0:10');
    expect(screen.getByRole('button', { name: 'Skip' })).toBeVisible();
  });

  it('says "Done" and vibrates at the end of a timed set, and nothing cuts it off', () => {
    const fake = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: fake, configurable: true });
    installSpeech();
    begin();
    for (let i = 0; i < 5; i++) click('Next');
    click('Go');
    for (let i = 0; i < 20 && said().at(-1) !== 'Go'; i++) advance(1);
    fake.mockClear();
    cutOff = [];
    advance(29);
    expect(said().at(-1)).toBe('1');
    advance(1);
    expect(said().at(-1)).toBe('Done.');
    expect(fake).toHaveBeenCalledWith([200]);
    // confirmed at once: the next announcement waits for "Done"
    click(/^Held it all/);
    expect(cutOff).toEqual([]);
    Reflect.deleteProperty(navigator, 'vibrate');
  });
});

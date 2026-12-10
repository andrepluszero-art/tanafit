import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const voice = vi.hoisted(() => ({ available: false, speaking: false, spoken: [] as string[] }));
vi.mock('@/lib/voice', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  isVoiceAvailable: () => voice.available,
  isSpeaking: () => voice.speaking,
  speak: (text: string) => void voice.spoken.push(text),
  cancel: () => undefined,
}));

import { firstSentence, MAX_ANNOUNCE_CHARS } from './announcement';
import { type GuidedStep, GuidedSteps } from './GuidedSteps';

const MOVE = 'Standing_Hip_Circles';
const SIDED = 'On_Your_Side_Quad_Stretch';
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const advance = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));

const steps: GuidedStep[] = [
  { stretchId: MOVE, seconds: 10, reverse: false },
  { stretchId: SIDED, seconds: 20, side: 'left', reverse: false },
];
/** Both sides of a move, then another move. */
const bothSides: GuidedStep[] = [
  { stretchId: SIDED, seconds: 20, side: 'left', reverse: false },
  { stretchId: SIDED, seconds: 20, side: 'right', reverse: false },
  { stretchId: MOVE, seconds: 10, reverse: false },
];

/** The preparation with the voice off: 5 s of wait and the "3, 2, 1". */
const prepare = () => advance(8);

beforeEach(() => {
  vi.useFakeTimers();
  voice.available = false;
  voice.speaking = false;
  voice.spoken.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('GuidedSteps', () => {
  it('shows the name, the counter and the countdown of the first step', () => {
    render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
    prepare();
    expect(screen.getByRole('heading', { name: 'Standing Hip Circles' })).toBeVisible();
    expect(screen.getByText('1 of 2')).toBeVisible();
    expect(screen.getByText('0:10', { selector: 'output' })).toBeVisible();
  });

  it('moves on by itself when the time is over, and calls onDone after the last step', () => {
    const onDone = vi.fn();
    render(<GuidedSteps steps={steps} onDone={onDone} />);
    prepare();
    advance(10);
    expect(screen.getByRole('heading', { name: 'On Your Side Quad Stretch' })).toBeVisible();
    expect(screen.getByText('2 of 2')).toBeVisible();
    expect(onDone).not.toHaveBeenCalled();
    prepare();
    advance(20);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('"Next" goes to the next step at once', () => {
    const onDone = vi.fn();
    render(<GuidedSteps steps={steps} onDone={onDone} />);
    prepare();
    click('Next');
    expect(screen.getByText('2 of 2')).toBeVisible();
    prepare();
    click('Next');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('pauses and resumes the countdown', () => {
    render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
    prepare();
    advance(3);
    click('Pause');
    advance(30);
    expect(screen.getByText('0:07', { selector: 'output' })).toBeVisible();
    click('Resume');
    advance(2);
    expect(screen.getByText('0:05', { selector: 'output' })).toBeVisible();
  });

  it('labels the side of a step, and the whole time is that of the step', () => {
    render(<GuidedSteps steps={bothSides} onDone={vi.fn()} />);
    prepare();
    expect(screen.getByText('Left side')).toBeVisible();
    expect(screen.getByText('0:20', { selector: 'output' })).toBeVisible();
    advance(10);
    expect(screen.queryByText('Reverse the direction')).not.toBeInTheDocument();
  });

  it('between the two sides of a move there is a 5 s pause, not the whole preparation', () => {
    render(<GuidedSteps steps={bothSides} onDone={vi.fn()} />);
    prepare();
    advance(20);
    expect(screen.getByText('2 of 3')).toBeVisible();
    expect(screen.getByText('Switch sides: now the right side')).toBeVisible();
    expect(screen.queryByText(/Next exercise/)).not.toBeInTheDocument();
    expect(screen.queryByText('0:20', { selector: 'output' })).not.toBeInTheDocument();
    advance(2);
    expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
    advance(3);
    expect(screen.getByText('Right side')).toBeVisible();
    expect(screen.getByText('0:20', { selector: 'output' })).toBeVisible();
    // after the right side, the next move has its whole preparation
    advance(20);
    expect(screen.getByText(/Next exercise/)).toBeVisible();
  });

  it('shows no side label for a step that has no side', () => {
    render(<GuidedSteps steps={[steps[0]!]} onDone={vi.fn()} />);
    prepare();
    expect(screen.queryByText(/side$/i)).not.toBeInTheDocument();
  });

  it('a step that reverses says so halfway through, with a vibration, and does not stop', () => {
    const fake = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: fake, configurable: true });
    render(
      <GuidedSteps
        steps={[{ stretchId: MOVE, seconds: 20, side: 'left', reverse: true }]}
        onDone={vi.fn()}
      />,
    );
    prepare();
    expect(screen.queryByText('Reverse the direction')).not.toBeInTheDocument();
    advance(10);
    expect(screen.getByText('Reverse the direction')).toBeVisible();
    expect(screen.getByText('0:10', { selector: 'output' })).toBeVisible();
    expect(fake).toHaveBeenCalledWith([200]);
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('hides the skip button without onSkip and shows it with its label', () => {
    const { rerender } = render(<GuidedSteps steps={steps} onDone={vi.fn()} skipLabel="Skip" />);
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    const onSkip = vi.fn();
    rerender(<GuidedSteps steps={steps} onDone={vi.fn()} onSkip={onSkip} skipLabel="Skip" />);
    click('Skip');
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('vibrates at the end of a step, when the phone can', () => {
    const fake = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: fake, configurable: true });
    render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
    prepare();
    advance(10);
    expect(fake).toHaveBeenCalledWith([200]);
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  describe('preparation', () => {
    it('shows the next exercise, a photo-less explanation and "I\'m ready" before every step', () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      expect(screen.getByRole('heading', { name: 'Standing Hip Circles' })).toBeVisible();
      expect(screen.getByText(/Next exercise/)).toBeVisible();
      expect(screen.getByRole('button', { name: "I'm ready" })).toBeVisible();
      expect(screen.queryByText('0:10', { selector: 'output' })).not.toBeInTheDocument();
      prepare();
      advance(10);
      // the second step has its own preparation
      expect(screen.getByText('2 of 2')).toBeVisible();
      expect(screen.getByRole('button', { name: "I'm ready" })).toBeVisible();
      expect(screen.queryByText('0:20', { selector: 'output' })).not.toBeInTheDocument();
    });

    it('counts 3, 2, 1 after 5 s and starts the time of the step only after that', () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      advance(4);
      expect(screen.queryByText('3', { selector: 'output' })).not.toBeInTheDocument();
      advance(1);
      expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
      advance(1);
      expect(screen.getByText('2', { selector: 'output' })).toBeVisible();
      advance(2);
      expect(screen.getByText('0:10', { selector: 'output' })).toBeVisible();
      advance(1);
      expect(screen.getByText('0:09', { selector: 'output' })).toBeVisible();
    });

    it('"I\'m ready" skips the wait and goes to the 3, 2, 1', () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      advance(1);
      click("I'm ready");
      expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
      advance(3);
      expect(screen.getByText('0:10', { selector: 'output' })).toBeVisible();
    });

    it("I'm ready restarts the clock: the 3 lasts a whole second", () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      advance(0.9);
      click("I'm ready");
      advance(0.99);
      expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
      advance(0.01);
      expect(screen.getByText('2', { selector: 'output' })).toBeVisible();
    });

    it('can be paused, and nothing moves while it is', () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      advance(2);
      click('Pause');
      advance(60);
      expect(screen.getByText('Paused')).toBeVisible();
      expect(screen.queryByText('0:10', { selector: 'output' })).not.toBeInTheDocument();
      click('Resume');
      advance(3);
      expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
    });

    it('also happens, with "I\'m ready", in a locked list: no "Next", the whole time is done', () => {
      const onDone = vi.fn();
      render(<GuidedSteps steps={[steps[0]!]} onDone={onDone} locked />);
      click("I'm ready");
      advance(3);
      expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
      advance(9);
      expect(onDone).not.toHaveBeenCalled();
      advance(1);
      expect(onDone).toHaveBeenCalledTimes(1);
    });
  });

  describe('voice', () => {
    beforeEach(() => {
      voice.available = true;
    });

    it('says "Done" when the last step is over, or the closing line it is given', () => {
      const onDone = vi.fn();
      const { unmount } = render(
        <GuidedSteps steps={[{ stretchId: MOVE, seconds: 10, reverse: false }]} onDone={onDone} />,
      );
      click("I'm ready");
      for (let i = 0; i < 3 + 10; i++) advance(1);
      expect(onDone).toHaveBeenCalledTimes(1);
      expect(voice.spoken.at(-1)).toBe('Done.');
      unmount();
      render(
        <GuidedSteps
          steps={[{ stretchId: MOVE, seconds: 10, reverse: false }]}
          onDone={vi.fn()}
          endLine="Cool-down finished, workout complete."
        />,
      );
      click("I'm ready");
      for (let i = 0; i < 3 + 10; i++) advance(1);
      expect(voice.spoken.at(-1)).toBe('Cool-down finished, workout complete.');
    });

    it('says "Done" only after the first step, then the next exercise, 3, 2, 1 and go', () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      expect(voice.spoken[0]).toMatch(/^Next exercise: Standing Hip Circles\./);
      expect(voice.spoken[0]).not.toMatch(/^Done/);
      click("I'm ready");
      for (let i = 0; i < 3; i++) advance(1);
      expect(voice.spoken.slice(1, 5)).toEqual(['3', '2', '1', 'Go']);
      advance(10);
      expect(voice.spoken.at(-1)).toMatch(
        /^Done\. Next exercise: On Your Side Quad Stretch, left side\./,
      );
    });

    it('a step that starts on the left says the side in the announcement and shows it while preparing', () => {
      render(<GuidedSteps steps={bothSides} onDone={vi.fn()} />);
      expect(voice.spoken[0]).toMatch(/^Next exercise: On Your Side Quad Stretch, left side\./);
      expect(screen.getByText('Left side')).toBeVisible();
      // the announcement still fits the wait of the preparation
      expect(voice.spoken[0]!.length).toBeLessThanOrEqual(MAX_ANNOUNCE_CHARS);
    });

    it('a step with no side says no side', () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      expect(voice.spoken[0]).not.toMatch(/side/);
      expect(screen.queryByText('Left side')).not.toBeInTheDocument();
    });

    it('never starts the 3, 2, 1 while the announcement is still being said', () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      voice.speaking = true;
      for (let i = 0; i < 20; i++) advance(1);
      expect(screen.queryByText('3', { selector: 'output' })).not.toBeInTheDocument();
      voice.speaking = false;
      advance(1);
      expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
    });

    it('waits at least as long as the announcement before the 3, 2, 1', () => {
      render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
      const long = Math.ceil((voice.spoken[0]?.length ?? 0) / 14);
      advance(Math.min(7, Math.max(5, long)) - 1);
      expect(screen.queryByText('3', { selector: 'output' })).not.toBeInTheDocument();
      advance(1);
      expect(screen.getByText('3', { selector: 'output' })).toBeVisible();
    });

    it('gives one tip from the instructions during a long step, never during a short one', () => {
      const tip =
        'Slowly draw a big circle with your left knee, opening the hip only as far as is comfortable, without pain.';
      render(
        <GuidedSteps steps={[{ stretchId: MOVE, seconds: 35, reverse: false }]} onDone={vi.fn()} />,
      );
      click("I'm ready");
      advance(3);
      expect(voice.spoken).not.toContain(tip);
      advance(5);
      expect(voice.spoken.filter((x) => x === tip)).toHaveLength(1);
    });

    it('says the explanation right after "go" when it did not fit in the announcement', () => {
      const id = 'Shoulder_Circles';
      render(
        <GuidedSteps steps={[{ stretchId: id, seconds: 35, reverse: false }]} onDone={vi.fn()} />,
      );
      expect(voice.spoken[0]).toBe('Next exercise: Shoulder Circles.');
      click("I'm ready");
      for (let i = 0; i < 3; i++) advance(1);
      expect(voice.spoken.at(-1)).toBe('Go');
      advance(1);
      // The first sentence of the instructions, which were left out of the announcement.
      const explanation = voice.spoken.at(-1) ?? '';
      expect(explanation).not.toBe('Go');
      expect(explanation.length).toBeGreaterThan(10);
      expect(explanation).toBe(firstSentence(explanation));
      expect(voice.spoken[0]).not.toContain(explanation);
      advance(30);
      expect(voice.spoken.filter((x) => x === explanation)).toHaveLength(1);
    });

    it('gives no tip on a step under 20 s', () => {
      render(
        <GuidedSteps steps={[{ stretchId: MOVE, seconds: 15, reverse: false }]} onDone={vi.fn()} />,
      );
      click("I'm ready");
      advance(3 + 15);
      expect(voice.spoken.some((x) => x.startsWith('Slowly draw'))).toBe(false);
    });
  });
});

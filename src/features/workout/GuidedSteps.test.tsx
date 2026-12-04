import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type GuidedStep, GuidedSteps } from './GuidedSteps';

const MOVE = 'Standing_Hip_Circles';
const SIDED = 'On_Your_Side_Quad_Stretch';
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const advance = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));

const steps: GuidedStep[] = [
  { stretchId: MOVE, seconds: 10, perSide: false },
  { stretchId: SIDED, seconds: 20, perSide: true },
];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('GuidedSteps', () => {
  it('shows the name, the counter and the countdown of the first step', () => {
    render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Standing Hip Circles' })).toBeVisible();
    expect(screen.getByText('1 of 2')).toBeVisible();
    expect(screen.getByText('0:10', { selector: 'output' })).toBeVisible();
  });

  it('moves on by itself when the time is over, and calls onDone after the last step', () => {
    const onDone = vi.fn();
    render(<GuidedSteps steps={steps} onDone={onDone} />);
    advance(10);
    expect(screen.getByRole('heading', { name: 'On Your Side Quad Stretch' })).toBeVisible();
    expect(screen.getByText('2 of 2')).toBeVisible();
    expect(onDone).not.toHaveBeenCalled();
    advance(20);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('"Next" goes to the next step at once', () => {
    const onDone = vi.fn();
    render(<GuidedSteps steps={steps} onDone={onDone} />);
    click('Next');
    expect(screen.getByText('2 of 2')).toBeVisible();
    click('Next');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('pauses and resumes the countdown', () => {
    render(<GuidedSteps steps={steps} onDone={vi.fn()} />);
    advance(3);
    click('Pause');
    advance(30);
    expect(screen.getByText('0:07', { selector: 'output' })).toBeVisible();
    click('Resume');
    advance(2);
    expect(screen.getByText('0:05', { selector: 'output' })).toBeVisible();
  });

  it('tells to switch sides at half time of a step done per side', () => {
    render(<GuidedSteps steps={[steps[1]!]} onDone={vi.fn()} />);
    expect(screen.getByText('Side 1 of 2')).toBeVisible();
    expect(screen.queryByText('Switch sides')).not.toBeInTheDocument();
    advance(10);
    expect(screen.getByText('Side 2 of 2')).toBeVisible();
    expect(screen.getByText('Switch sides')).toBeVisible();
  });

  it('shows no side hint for a step that is not per side', () => {
    render(<GuidedSteps steps={[steps[0]!]} onDone={vi.fn()} />);
    expect(screen.queryByText(/^Side \d of 2$/)).not.toBeInTheDocument();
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
    advance(10);
    expect(fake).toHaveBeenCalledWith([200]);
    Reflect.deleteProperty(navigator, 'vibrate');
  });
});

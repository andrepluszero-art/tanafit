import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as engine from '@/engine';
import { beep } from '@/lib/beep';
import { navigate } from '@/lib/router';
import { actions, useAppStore } from '@/store';

import { WorkoutScreen } from './WorkoutScreen';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), chime: vi.fn() }));
vi.mock('@/engine', async (importOriginal) => {
  const original = await importOriginal<typeof engine>();
  return { ...original, buildWarmUp: vi.fn(original.buildWarmUp) };
});

// The sample plan starts on Monday 2026-10-19 with "Full body A" (14 sets, 6 exercises: squat 3,
// bench press 2, row 3, deadlift 2, pullover 2, plank 2).
const FIRST = '2026-10-19';
const state = () => useAppStore.getState().state;
const logs = () => useAppStore.getState().setLogs[FIRST];
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const advance = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
/** "I did fewer", then the number in the grid. */
const logFewer = (value: number) => {
  click('I did fewer');
  click(String(value));
};

/** Opens the workout and gets past the warm-up notice. */
function begin() {
  render(<WorkoutScreen sessionId={FIRST} />);
  click('Skip the warm-up');
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 9, 14, 12, 0) });
  navigate({ name: 'allenamento', sessionId: FIRST }, { replace: true });
});

afterEach(() => {
  vi.mocked(beep).mockClear();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) });
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('WorkoutScreen: start', () => {
  it('opens with the warm-up intro and saves the workout as started at the first set', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.getByText(/Before you start: a few moves/)).toBeVisible();
    expect(state().active).toBeNull();
    click(/^Start the warm-up \(\d+ min\)$/);
    // Saved as started only at the first set, so leaving during the warm-up brings it back.
    expect(state().active).toBeNull();
    click('Skip the warm-up');
    expect(state().active).toMatchObject({ kind: 'strength', sessionId: FIRST });
  });

  it('explains alternating sets once, before the start', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.getByText(/^Alternating sets: do one set of an exercise/)).toBeVisible();
  });

  it('lets an adult skip the warm-up at the start and lands on set 1', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    click('Skip the warm-up');
    expect(screen.getByText('Set 1 of 4')).toBeVisible();
    expect(state().active).toMatchObject({ kind: 'strength', sessionId: FIRST });
  });

  it('lets an adult skip from the middle of the moves', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    click(/^Start the warm-up/);
    expect(screen.getByText(/^1 of \d+$/)).toBeVisible();
    click('Skip the warm-up');
    expect(screen.getByText('Set 1 of 4')).toBeVisible();
  });

  it('plays the moves, then the light set, then set 1', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    click(/^Start the warm-up/);
    const total = Number(screen.getByText(/^1 of \d+$/).textContent?.split(' of ')[1]);
    for (let i = 0; i < total; i++) {
      click("I'm ready"); // the preparation of every move: wait skipped, then 3, 2, 1
      advance(3);
      click('Next');
    }
    expect(screen.getByText('Light set', { selector: 'p' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Dumbbell Goblet Squat' })).toBeVisible();
    expect(screen.queryByText('Set 1 of 4')).not.toBeInTheDocument();
    click("Done, let's go");
    expect(screen.getByText('Set 1 of 4')).toBeVisible();
  });

  describe('a timed light set', () => {
    const timedLight = async () => {
      const original = await vi.importActual<typeof engine>('@/engine');
      vi.mocked(engine.buildWarmUp).mockImplementation((...args) => ({
        ...original.buildWarmUp(...args),
        moves: [],
        lightSet: { exerciseId: 'Plank', seconds: 25 },
      }));
    };
    afterEach(() => vi.mocked(engine.buildWarmUp).mockReset());

    it('shows a start button and a countdown before the done button', async () => {
      await timedLight();
      render(<WorkoutScreen sessionId={FIRST} />);
      click(/^Start the warm-up/);
      expect(screen.getByText('25', { selector: 'output' })).toBeVisible();
      click('Go');
      for (let i = 0; i < 3; i++) advance(1); // 3, 2, 1, go
      advance(5);
      expect(screen.getByText('20', { selector: 'output' })).toBeVisible();
      advance(20);
      expect(screen.queryByRole('button', { name: 'Go' })).not.toBeInTheDocument();
      click("Done, let's go");
      expect(screen.getByText('Set 1 of 4')).toBeVisible();
    });

    it('keeps the done button locked for a minor until the countdown ends', async () => {
      actions.setProfile({ age: 16 });
      await timedLight();
      render(<WorkoutScreen sessionId={FIRST} />);
      click(/^Start the warm-up/);
      expect(screen.getByRole('button', { name: "Done, let's go" })).toBeDisabled();
      click('Go');
      for (let i = 0; i < 3; i++) advance(1); // 3, 2, 1, go
      advance(10);
      expect(screen.getByRole('button', { name: "Done, let's go" })).toBeDisabled();
      advance(15);
      expect(screen.getByRole('button', { name: "Done, let's go" })).toBeEnabled();
    });
  });

  it('gives a minor no way to skip the warm-up', () => {
    actions.setProfile({ age: 16 });
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.queryByRole('button', { name: 'Skip the warm-up' })).not.toBeInTheDocument();
    click(/^Start the warm-up/);
    expect(screen.queryByRole('button', { name: 'Skip the warm-up' })).not.toBeInTheDocument();
    // No "Next" either: every move runs its whole time.
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    for (let i = 0; i < 400 && !screen.queryByRole('button', { name: "Done, let's go" }); i++) {
      expect(screen.queryByRole('button', { name: 'Skip the warm-up' })).not.toBeInTheDocument();
      advance(1);
    }
    expect(screen.getByRole('button', { name: "Done, let's go" })).toBeDisabled();
    advance(20);
    click("Done, let's go");
    expect(screen.getByText('Set 1 of 4')).toBeVisible();
  });

  it('brings the warm-up back when the screen is left before the first set', () => {
    actions.setProfile({ age: 16 });
    const { unmount } = render(<WorkoutScreen sessionId={FIRST} />);
    click(/^Start the warm-up/);
    expect(state().active).toBeNull();
    unmount();
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.getByRole('button', { name: /^Start the warm-up/ })).toBeVisible();
  });

  it('counts the workout time from the start of the warm-up', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    const began = Date.now();
    click(/^Start the warm-up/);
    advance(60);
    click('Skip the warm-up');
    expect(state().active?.startedAt).toBe(began);
  });

  it('shows one exercise per screen with where the user is and what comes next', () => {
    begin();
    expect(screen.getByRole('heading', { name: 'Dumbbell Goblet Squat' })).toBeVisible();
    expect(screen.getByText('Set 1 of 4')).toBeVisible();
    expect(screen.getByText('6 reps · 2 kg')).toBeVisible();
    expect(screen.getByText('Next: Dumbbell Bench Press, set 1 of 2')).toBeVisible();
    // Alternating sets: the squat and the bench press are done one set after the other.
    expect(
      screen.getByText('A1 · Alternating sets: Dumbbell Goblet Squat ↔ Dumbbell Bench Press'),
    ).toBeVisible();
    expect(screen.getAllByText('Exercise 1 of 6').length).toBeGreaterThan(0);
  });

  it('shows the photos of the exercise during the set and of the next one during the rest', () => {
    begin();
    expect(
      screen.getByRole('button', {
        name: 'Open the photos of “Dumbbell Goblet Squat” full screen',
      }),
    ).toBeVisible();
    click('All done (6)');
    expect(
      within(screen.getByRole('timer')).getByRole('button', {
        name: 'Open the photos of “Dumbbell Bench Press” full screen',
      }),
    ).toBeVisible();
  });

  it('has no effort rating, no prescription editor and no keyboard field', () => {
    begin();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Weight, kg')).not.toBeInTheDocument();
    expect(screen.queryByText(/Perceived effort/)).not.toBeInTheDocument();
    expect(screen.queryByText(/≈1RM/)).not.toBeInTheDocument();
  });

  it('asks for the wake lock', () => {
    const request = vi.fn().mockResolvedValue({ release: vi.fn(), addEventListener: vi.fn() });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    begin();
    expect(request).toHaveBeenCalledWith('screen');
  });

  it('does not start a second workout while another one is in progress', () => {
    actions.startWorkout({ kind: 'cardio', activity: 'run' }, Date.now());
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.getByText('Another workout is in progress.')).toBeVisible();
    expect(screen.queryByText('Skip the warm-up')).not.toBeInTheDocument();
  });
});

describe('WorkoutScreen: logging a set', () => {
  it('logs "All done" and starts the rest without further questions', () => {
    begin();
    click('All done (6)');
    expect(logs()).toEqual({ Goblet_Squat: [6, null, null, null] });
    const timer = screen.getByRole('timer');
    // Inside a pair the rest is the short switch, not the 1:45 of the exercise.
    expect(timer).toHaveTextContent('0:30');
    expect(timer).toHaveTextContent('Next: Dumbbell Bench Press, set 1 of 2');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('lowers the next set when much less was done', () => {
    begin();
    logFewer(4);
    expect(logs()?.Goblet_Squat).toEqual([4, null, null, null]);
    // The bench press comes first; the lowered squat set is announced after it.
    click('Skip');
    click(/^All done/);
    expect(screen.getByText('OK, next set 4 instead of 6')).toBeVisible();
    click('Skip');
    expect(screen.getByText('Set 2 of 4')).toBeVisible();
    expect(screen.getByRole('button', { name: 'All done (4)' })).toBeVisible();
  });

  it('does not lower the next set for a little less', () => {
    begin();
    logFewer(5);
    expect(screen.queryByText(/^OK, next set/)).not.toBeInTheDocument();
    click('Skip');
    expect(screen.getByRole('button', { name: 'All done (6)' })).toBeVisible();
  });

  it('offers the numbers from 0 to the plan, and up to twice the plan with "I did more"', () => {
    begin();
    click('I did fewer');
    const grid = screen.getByRole('group', { name: 'How many did you do?' });
    const numbers = () =>
      within(grid)
        .getAllByRole('button')
        .map((b) => Number(b.textContent));
    expect(numbers()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    click('I did more');
    expect(numbers()).toEqual([7, 8, 9, 10, 11, 12]);
    click('12');
    expect(logs()?.Goblet_Squat).toEqual([12, null, null, null]);
  });

  it('closes the grid with "Back" without logging anything', () => {
    begin();
    click('I did fewer');
    click('Back');
    expect(screen.getByRole('button', { name: 'All done (6)' })).toBeVisible();
    expect(logs()?.Goblet_Squat).toBeUndefined();
  });

  it('keeps "All done" and "I did fewer" in a bar pinned to the bottom of the screen', () => {
    begin();
    const main = screen.getByRole('button', { name: 'All done (6)' });
    const fewer = screen.getByRole('button', { name: 'I did fewer' });
    expect(main.parentElement).toBe(fewer.parentElement);
    expect(main.parentElement?.className).toMatch(/confirm/);
    expect(screen.queryByRole('button', { name: 'One more' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'One less' })).not.toBeInTheDocument();
  });

  it('proposes to skip the exercise after 0 reps', () => {
    begin();
    logFewer(0);
    expect(logs()?.Goblet_Squat).toEqual([0, null, null, null]);
    expect(screen.getByRole('heading', { name: '0 reps: it happens' })).toBeVisible();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    click('Skip the exercise');
    expect(screen.getByRole('heading', { name: 'Dumbbell Bench Press' })).toBeVisible();
  });

  it('goes on straight with the normal rest when the other exercise of the pair is skipped', () => {
    begin();
    logFewer(0);
    click('Skip the exercise');
    expect(screen.getByRole('heading', { name: 'Dumbbell Bench Press' })).toBeVisible();
    click(/^All done/);
    const timer = screen.getByRole('timer');
    expect(timer).toHaveTextContent('1:45');
    expect(timer).toHaveTextContent('Next: set 2 of 2');
  });

  it('offers the easier variant after 0 reps, from this session on only', () => {
    begin();
    logFewer(0);
    click(/^Easier variant/);
    expect(state().easierSwaps).toEqual([
      { exerciseId: 'Goblet_Squat', easierId: 'Bodyweight_Squat', from: FIRST },
    ]);
    expect(state().swaps).toEqual({});
    // The 0 is dropped with the original, and the workout goes on with the easier variant.
    expect(logs()?.Goblet_Squat).toBeUndefined();
    expect(screen.getByRole('heading', { name: 'Bodyweight Squat' })).toBeVisible();
    expect(screen.getByText('Set 1 of 4')).toBeVisible();
  });

  it('corrects the last set and recomputes what follows', () => {
    begin();
    click('All done (6)');
    click('Correct the last set');
    expect(screen.getByText('Set 1 of 4')).toBeVisible();
    logFewer(4);
    expect(logs()?.Goblet_Squat).toEqual([4, null, null, null]);
    expect(state().overrides[`Goblet_Squat|${FIRST}`]).toEqual({ reps: 4 });
    click('Skip');
    click(/^All done/);
    expect(screen.getByText('OK, next set 4 instead of 6')).toBeVisible();
  });

  it('moves on to the next set and then to the next exercise when the rest is over', () => {
    begin();
    click('All done (6)');
    advance(29);
    expect(screen.getByRole('timer')).toBeInTheDocument();
    advance(2);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    // Alternating sets: after the squat comes the bench press, then the squat again.
    expect(screen.getByRole('heading', { name: 'Dumbbell Bench Press' })).toBeVisible();
    expect(screen.getByText('Set 1 of 2')).toBeVisible();

    click(/^All done/);
    click('Skip');
    expect(screen.getByRole('heading', { name: 'Dumbbell Goblet Squat' })).toBeVisible();
    expect(screen.getByText('Set 2 of 4')).toBeVisible();

    // Squat 2, bench press 2, then the bench press is done: the squat goes on alone.
    click('All done (6)');
    click('Skip');
    click(/^All done/);
    click('Skip');
    expect(screen.getByText('Set 3 of 4')).toBeVisible();
    click('All done (6)');
    expect(screen.getByRole('timer')).toHaveTextContent('Next: set 4 of 4');
    click('Skip');
    click('All done (6)');
    // The rest is the normal one, and what follows is the next pair.
    expect(screen.getByRole('timer')).toHaveTextContent('1:45');
    expect(screen.getByRole('timer')).toHaveTextContent('Next: One-Arm Dumbbell Row');
    click('Skip');
    expect(screen.getByRole('heading', { name: 'One-Arm Dumbbell Row' })).toBeVisible();
    expect(screen.getAllByText('Exercise 3 of 6').length).toBeGreaterThan(0);
  });

  it('measures the rest of the first exercise of a pair on the clock, not on estimates', () => {
    begin();
    click('All done (6)'); // squat, set 1: rests 1:45
    click('Skip');
    advance(60); // the bench press set takes a full minute
    click(/^All done/);
    expect(screen.getByRole('timer')).toHaveTextContent('0:45');
    expect(screen.getByRole('timer')).toHaveTextContent('Next: Dumbbell Goblet Squat');
  });

  it('goes back to the first exercise after only the 10 s to change equipment when its rest already passed', () => {
    begin();
    click('All done (6)');
    click('Skip');
    advance(110);
    click(/^All done/);
    expect(screen.getByText('0:10', { selector: 'output' })).toBeVisible();
    advance(10);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dumbbell Goblet Squat' })).toBeVisible();
  });

  it('ends the workout with the saved end screen after the very last set', () => {
    const done = {
      Goblet_Squat: [6, 6, 6, 6],
      Dumbbell_Bench_Press: [6, 6],
      'One-Arm_Dumbbell_Row': [6, 6, 6, 6],
      'Stiff-Legged_Dumbbell_Deadlift': [6, 6, 6],
    };
    useAppStore.setState({
      setLogs: {
        [FIRST]: { ...done, 'Straight-Arm_Dumbbell_Pullover': [6, 6, null], Plank: [30, 30, 30] },
      },
    });
    begin();
    // The set on screen is the only one left: nothing comes after it.
    expect(screen.getByText('Next: end of the workout')).toBeVisible();
    click(/^All done/);
    expect(state().done[FIRST]).toBe(true);
    expect(state().active).toBeNull();
    expect(useAppStore.getState().workouts).toHaveLength(1);
    expect(screen.getByText('Saved in your history')).toBeVisible();
    expect(window.location.hash).not.toBe(`#/session/${FIRST}`);
  });
});

describe('WorkoutScreen: timed exercise', () => {
  it('counts down with beeps at 3-2-1 and at zero, then asks for the seconds', () => {
    begin();
    for (let i = 0; i < 5; i++) click('Next');
    expect(screen.getByRole('heading', { name: 'Plank' })).toBeVisible();
    click('Go');
    // One second at a time, so that every tick is rendered as it would be on a phone.
    for (let i = 0; i < 33; i++) advance(1);
    const ticks = vi.mocked(beep).mock.calls.filter(([kind]) => kind === 'tick');
    expect(ticks).toHaveLength(6); // 3-2-1 before the set and 3-2-1 before its end
    expect(beep).toHaveBeenLastCalledWith('end');
    click('I held less');
    click('25 s');
    expect(logs()?.Plank).toEqual([25, null, null]);
  });
});

describe('WorkoutScreen: moving around', () => {
  it('moves between exercises with the buttons', () => {
    begin();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    click('Next');
    expect(screen.getByRole('heading', { name: 'Dumbbell Bench Press' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    click('Previous');
    expect(screen.getByRole('heading', { name: 'Dumbbell Goblet Squat' })).toBeVisible();
  });

  it('asks before leaving, and leaving keeps the workout open', () => {
    begin();
    click('Exit');
    const dialog = screen.getByRole('dialog', { name: 'Leave the workout?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    click('Exit');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Exit' }));
    expect(window.location.hash).toBe('#/plan');
    expect(state().active).not.toBeNull();
  });
});

describe('WorkoutScreen: reopening', () => {
  it('within 12 hours proposes to resume at the right set', () => {
    const startedAt = Date.now() - 11 * 3_600_000;
    actions.startWorkout({ kind: 'strength', sessionId: FIRST }, startedAt);
    useAppStore.setState({ setLogs: { [FIRST]: { Goblet_Squat: [6, null, null, null] } } });
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.getByText('Resume from: Dumbbell Bench Press, set 1 of 2.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /warm-up/ })).not.toBeInTheDocument();
    click('Resume');
    expect(screen.getByText('Set 1 of 2')).toBeVisible();
    expect(state().active?.startedAt).toBe(startedAt);
  });

  it('after 12 hours offers to save it as it is or discard it', () => {
    actions.startWorkout({ kind: 'strength', sessionId: FIRST }, Date.now() - 13 * 3_600_000);
    useAppStore.setState({ setLogs: { [FIRST]: { Goblet_Squat: [6, 6, 6] } } });
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(screen.queryByRole('button', { name: 'Resume' })).not.toBeInTheDocument();
    click('Save it as it is');
    expect(state().active).toBeNull();
    expect(useAppStore.getState().workouts).toHaveLength(1);
    expect(useAppStore.getState().workouts[0]).toMatchObject({ sessionId: FIRST, minutes: 33 });
    // Exercises never started are not counted as done.
    expect(useAppStore.getState().history.map((entry) => entry.exerciseId)).toEqual([
      'Goblet_Squat',
    ]);
  });

  it('after 12 hours "Discard" asks first, then drops the workout and the sets already logged', () => {
    actions.startWorkout({ kind: 'strength', sessionId: FIRST }, Date.now() - 13 * 3_600_000);
    actions.logSet(FIRST, 'Goblet_Squat', 0, 3);
    expect(logs()?.Goblet_Squat).toEqual([3, null, null, null]);
    expect(state().overrides[`Goblet_Squat|${FIRST}`]).toBeDefined();
    render(<WorkoutScreen sessionId={FIRST} />);
    click('Discard');
    expect(screen.getByText('The sets already done will be deleted.')).toBeVisible();
    // Not yet: asking can be cancelled.
    click('Cancel');
    expect(state().active).not.toBeNull();
    expect(logs()?.Goblet_Squat).toEqual([3, null, null, null]);
    click('Discard');
    click('Discard the workout');
    expect(state().active).toBeNull();
    expect(useAppStore.getState().workouts).toEqual([]);
    expect(logs()).toBeUndefined();
    expect(state().overrides[`Goblet_Squat|${FIRST}`]).toBeUndefined();
    expect(window.location.hash).toBe('#/plan');
  });
});

describe('WorkoutScreen: leaving', () => {
  it('"Exit" keeps the sets; "Discard workout" asks first and then deletes them', () => {
    begin();
    click('All done (6)');
    expect(logs()?.Goblet_Squat).toEqual([6, null, null, null]);
    click('Exit');
    expect(screen.getByRole('button', { name: 'Discard workout' })).toBeVisible();
    click('Discard workout');
    expect(screen.getByText('The sets already done will be deleted.')).toBeVisible();
    click('Cancel');
    expect(state().active).not.toBeNull();
    expect(logs()?.Goblet_Squat).toEqual([6, null, null, null]);
    click('Discard workout');
    click('Discard the workout');
    expect(state().active).toBeNull();
    expect(logs()).toBeUndefined();
    expect(window.location.hash).toBe('#/plan');
  });
});

describe('WorkoutScreen: skipping an exercise and correcting the last set', () => {
  const allButSquat = {
    'Stiff-Legged_Dumbbell_Deadlift': [6, 6, 6],
    Dumbbell_Bench_Press: [6, 6],
    'One-Arm_Dumbbell_Row': [6, 6, 6, 6],
    Plank: [30, 30, 30],
  };
  const failSquat = () => {
    logFewer(0);
  };

  it('does not come back to a skipped exercise: the workout ends and logs nothing for it', () => {
    useAppStore.setState({
      setLogs: { [FIRST]: { ...allButSquat, 'Straight-Arm_Dumbbell_Pullover': [6, 6, null] } },
    });
    begin();
    failSquat();
    click('Skip the exercise');
    expect(screen.getByRole('heading', { name: 'Dumbbell Pullover' })).toBeVisible();
    click(/^All done/);
    expect(screen.getByText('Saved in your history')).toBeVisible();
    expect(state().done[FIRST]).toBe(true);
    expect(logs()?.Goblet_Squat).toEqual([null, null, null, null]);
    expect(state().overrides[`Goblet_Squat|${FIRST}`]).toBeUndefined();
    expect(useAppStore.getState().history.some((e) => e.exerciseId === 'Goblet_Squat')).toBe(false);
  });

  it('ends the workout when the skipped exercise was the only one left', () => {
    useAppStore.setState({
      setLogs: { [FIRST]: { ...allButSquat, 'Straight-Arm_Dumbbell_Pullover': [6, 6, 6] } },
    });
    begin();
    failSquat();
    click('Skip the exercise');
    expect(screen.getByText('Saved in your history')).toBeVisible();
    expect(state().done[FIRST]).toBe(true);
    expect(state().active).toBeNull();
    expect(useAppStore.getState().history.some((e) => e.exerciseId === 'Goblet_Squat')).toBe(false);
  });

  it('corrects the last set of the workout from the end screen', () => {
    useAppStore.setState({
      setLogs: {
        [FIRST]: {
          ...allButSquat,
          Goblet_Squat: [6, 6, 6, 6],
          'Straight-Arm_Dumbbell_Pullover': [6, 6, null],
        },
      },
    });
    begin();
    click(/^All done/);
    expect(screen.getByText('Saved in your history')).toBeVisible();
    click('Correct the last set');
    logFewer(4);
    expect(logs()?.['Straight-Arm_Dumbbell_Pullover']).toEqual([6, 6, 4]);
    expect(state().overrides[`Straight-Arm_Dumbbell_Pullover|${FIRST}`]).toEqual({ reps: 4 });
    expect(
      useAppStore.getState().history.find((e) => e.exerciseId === 'Straight-Arm_Dumbbell_Pullover')
        ?.reps,
    ).toBe(4);
    expect(screen.getByRole('button', { name: 'Correct the last set' })).toBeVisible();
  });
});

describe('WorkoutScreen: vibration', () => {
  afterEach(() => Reflect.deleteProperty(navigator, 'vibrate'));

  it('vibrates at the end of a countdown and at the end of a rest, when the phone can', () => {
    const fake = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: fake, configurable: true });
    begin();
    click('All done (6)');
    for (let i = 0; i < 105; i++) advance(1);
    expect(fake).toHaveBeenCalledWith([200, 100, 200]);
    fake.mockClear();
    for (let i = 0; i < 5; i++) click('Next');
    click('Go');
    for (let i = 0; i < 33; i++) advance(1);
    expect(fake).toHaveBeenCalledWith([200]);
  });
});

describe('WorkoutScreen: theme and size', () => {
  afterEach(() => {
    localStorage.removeItem('tanafit.workoutTheme');
    delete document.documentElement.dataset.theme;
  });

  it('follows the app theme by default', () => {
    render(<WorkoutScreen sessionId={FIRST} />);
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Dark theme: off' })).toBeVisible();
  });

  it('can be dark during the workout, chosen at the start, and the app theme comes back', () => {
    const { unmount } = render(<WorkoutScreen sessionId={FIRST} />);
    click('Dark theme: off');
    expect(localStorage.getItem('tanafit.workoutTheme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    click('Skip the warm-up');
    expect(document.documentElement.dataset.theme).toBe('dark');
    unmount();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('uses the workout type classes: name, number and main button', () => {
    begin();
    expect(screen.getByRole('heading', { level: 1 }).className).toMatch(/name/);
    expect(screen.getByRole('button', { name: 'All done (6)' }).className).toMatch(/main/);
  });
});

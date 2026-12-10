import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { warmUpSeconds } from '@/engine';
import { navigate } from '@/lib/router';
import { actions, CATALOG, derivePlan, plannedTarget, useAppStore } from '@/store';

import { FinishView } from './FinishView';

// The sample plan starts on Monday 2026-10-19 with "Full body A" (14 sets, 6 exercises).
const FIRST = '2026-10-19';
const MIN = 60_000;
const state = () => useAppStore.getState().state;
const session = () => derivePlan(state()).plan.sessions.find((s) => s.id === FIRST)!;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

/** Starts the workout `ago` minutes back and logs every set as planned, except the `lowered` ones. */
function workoutDone(ago: number, lowered: Record<string, number> = {}) {
  const startedAt = Date.now() - ago * MIN;
  actions.startWorkout({ kind: 'strength', sessionId: FIRST }, startedAt);
  for (const item of session().items) {
    const planned = plannedTarget(state(), FIRST, item.exerciseId) ?? 0;
    for (let i = 0; i < item.sets; i++)
      actions.logSet(
        FIRST,
        item.exerciseId,
        i,
        i === 0 ? (lowered[item.exerciseId] ?? planned) : planned,
      );
  }
  return startedAt;
}

describe('FinishView', () => {
  it('saves by itself, with the time from the start, and asks for no minutes or effort', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.getByText('Saved in your history')).toBeVisible();
    expect(useAppStore.getState().workouts).toHaveLength(1);
    expect(useAppStore.getState().workouts[0]).toMatchObject({
      kind: 'strength',
      sessionId: FIRST,
      minutes: 40,
      rpe: null,
    });
    expect(state().active).toBeNull();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByText(/Perceived effort|Duration/)).not.toBeInTheDocument();
  });

  it('does not store an absurd duration for a workout left open', () => {
    const startedAt = workoutDone(5 * 60);
    render(<FinishView session={session()} startedAt={startedAt} />);
    // Twice the planned 33 minutes and the warm-up at most.
    const planned = 33 + Math.ceil(warmUpSeconds(session(), CATALOG) / 60);
    expect(useAppStore.getState().workouts[0]?.minutes).toBe(2 * planned);
  });

  it('uses the duration it is given when the workout is saved as it is', () => {
    const startedAt = workoutDone(13 * 60);
    render(<FinishView session={session()} startedAt={startedAt} minutes={45} />);
    expect(useAppStore.getState().workouts[0]?.minutes).toBe(45);
  });

  it('asks "Easy / Just right / Hard" as an optional question', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.getByText('How was it?')).toBeVisible();
    for (const name of ['Easy', 'Just right', 'Hard'])
      expect(screen.getByRole('button', { name })).toBeEnabled();
    expect(state().endFeedback[FIRST]).toBeUndefined();
    expect(screen.queryByText(/^Next time/)).not.toBeInTheDocument();
  });

  it('after "Hard" says what changes next time and why', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    click('Hard');
    expect(state().endFeedback[FIRST]).toBe('hard');
    expect(screen.getByText('Next time: one set fewer, because you said Hard')).toBeVisible();
  });

  it('after "Easy" says +1 rep for bodyweight exercises and to report more with +', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    click('Easy');
    expect(state().endFeedback[FIRST]).toBe('easy');
    expect(
      screen.getByText(
        'Next time: +1 rep (+5 s if timed) on bodyweight exercises, because you said Easy. If you do more, report it with +',
      ),
    ).toBeVisible();
  });

  it('after "Just right" says nothing changes because of the answer', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    click('Just right');
    expect(state().endFeedback[FIRST]).toBe('ok');
    expect(screen.getByText('Next time: nothing changes')).toBeVisible();
  });

  it('summarises the duration and the sets done out of the planned ones', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.getByText('40 min · 19 of 19 sets')).toBeVisible();
  });

  it('counts the sets not done against the planned ones', () => {
    const startedAt = workoutDone(40);
    const first = session().items[0]!;
    actions.logSet(FIRST, first.exerciseId, 0, null, []);
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.getByText('40 min · 18 of 19 sets')).toBeVisible();
  });

  it('keeps the message for the den short: only the minutes', () => {
    const startedAt = workoutDone(40);
    useAppStore.setState({
      state: { ...state(), social: { ...state().social, displayName: 'Anna' } },
    });
    render(<FinishView session={session()} startedAt={startedAt} />);
    click('Share');
    const message = screen.getByText(/Anna/, { selector: 'p' });
    expect(message).toHaveTextContent(/40/);
    expect(message).not.toHaveTextContent(/kcal|Full body|fatica/i);
  });

  it('lists the sets that were lowered today', () => {
    const startedAt = workoutDone(40, { Goblet_Squat: 4 });
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.getByText('Lowered today')).toBeVisible();
    expect(screen.getByText('Dumbbell Goblet Squat: 4 instead of 6')).toBeVisible();
  });

  it('says nothing about lowered sets when all went as planned', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.queryByText('Lowered today')).not.toBeInTheDocument();
  });

  it('announces a level that went up in this session', () => {
    const startedAt = workoutDone(40);
    useAppStore.setState({
      state: {
        ...state(),
        profile: {
          ...state().profile,
          levelHistory: [
            { from: '2026-10-20', levels: { push: 1, pull: 0, legs: 0, posterior: 0, core: 0 } },
          ],
        },
      },
    });
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.getByText(/^Push: level 1\./)).toBeVisible();
  });

  it('shows no level notice when no level went up', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.queryByText(/: level \d/)).not.toBeInTheDocument();
  });

  it('has no body weight and no backup reminder', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.queryByLabelText('Weight (kg)')).not.toBeInTheDocument();
    expect(screen.queryByText(/backup/i)).not.toBeInTheDocument();
  });

  it('offers "Share", then "Done" goes to the plan', () => {
    const startedAt = workoutDone(40);
    useAppStore.setState({
      state: { ...state(), social: { ...state().social, displayName: 'Anna' } },
    });
    render(<FinishView session={session()} startedAt={startedAt} />);
    click('Share');
    expect(screen.getByRole('dialog', { name: 'Message for the den' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const spy = vi.fn();
    window.addEventListener('hashchange', spy);
    click('Done');
    expect(window.location.hash).toBe('#/plan');
    window.removeEventListener('hashchange', spy);
    navigate({ name: 'plan' }, { replace: true });
  });

  it('keeps "Correct the last set", with "Share" above the primary "Done"', () => {
    const startedAt = workoutDone(40);
    const item = session().items.at(-1)!;
    render(
      <FinishView
        session={session()}
        startedAt={startedAt}
        last={{ exerciseId: item.exerciseId, set: item.sets - 1 }}
      />,
    );
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names.slice(-3)).toEqual(['Correct the last set', 'Share', 'Done']);
    expect(screen.queryByRole('button', { name: /Signal|Close/ })).not.toBeInTheDocument();
  });

  it('runs the cool-down after the save, and says it is done', () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ['setInterval', 'clearInterval'] });
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    expect(screen.getByText(/^Cool-down \(\d+ min\)$/)).toBeVisible();
    click('Start the cool-down');
    expect(screen.getByText(/^1 of \d+$/)).toBeVisible();
    const total = Number(screen.getByText(/^1 of \d+$/).textContent?.split(' of ')[1]);
    for (let i = 0; i < total; i++) {
      click("I'm ready"); // the preparation of every stretch: wait skipped, then 3, 2, 1
      act(() => void vi.advanceTimersByTime(3000));
      click('Next');
    }
    expect(screen.getByText('Cool-down done. Well done!')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Start the cool-down' })).not.toBeInTheDocument();
    expect(useAppStore.getState().workouts).toHaveLength(1);
    // The minutes of the cool-down are added to the saved duration, once.
    expect(useAppStore.getState().workouts[0]).toMatchObject({ minutes: 41, coolDown: 1 });
    vi.useRealTimers();
  });

  it('lets the cool-down be skipped, back to the finish view', () => {
    const startedAt = workoutDone(40);
    render(<FinishView session={session()} startedAt={startedAt} />);
    click('Start the cool-down');
    click('Skip');
    expect(screen.getByText('Saved in your history')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Start the cool-down' })).toBeVisible();
    // Skipped: nothing is added.
    expect(useAppStore.getState().workouts[0]?.minutes).toBe(40);
    expect(useAppStore.getState().workouts[0]?.coolDown).toBeUndefined();
  });
});

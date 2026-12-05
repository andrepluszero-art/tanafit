import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { beep } from '@/lib/beep';
import { navigate } from '@/lib/router';
import { useAppStore } from '@/store';
import { createSampleSnapshot } from '@/store/defaults';
import { TEST_TODAY } from '@/test/setup';

import { retestDue } from './retestDue';
import { RetestReminder } from './RetestReminder';
import { TimedTest } from './TimedTest';

vi.mock('@/lib/beep', () => ({ beep: vi.fn() }));

beforeEach(() => {
  // A real first launch: no age, no safety answers, no test.
  const sample = createSampleSnapshot(TEST_TODAY);
  // The sample owns a bar: these tests start without, the pull-up ones add it.
  useAppStore.setState({
    ...sample,
    state: { ...sample.state, equipment: { ...sample.state.equipment, bar: false } },
  });
  navigate({ name: 'plan' }, { replace: true });
});

afterEach(() => {
  tickBar = false;
  navigate({ name: 'plan' }, { replace: true });
  vi.mocked(beep).mockClear();
});

const state = () => useAppStore.getState().state;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

async function enterAge(age: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Next' })); // welcome
  await userEvent.type(screen.getByLabelText('Age'), age);
}

let tickBar = false;
/** The equipment and days step of a first launch: ticks the bar when the test needs it. */
async function passSetup() {
  expect(screen.getByRole('heading', { name: 'Equipment and days' })).toBeVisible();
  if (tickBar) await userEvent.click(screen.getByRole('checkbox', { name: 'Pull-up bar' }));
  await click('Next');
}

async function answerSafety(answers: ('Yes' | 'No')[]) {
  for (const answer of answers) await click(answer);
}

const ALL_NO = Array<'No'>(6).fill('No');

describe('first launch', () => {
  it('sends a fresh install to the welcome with the fixed sentence', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Welcome to TanaFit' })).toBeVisible();
    expect(screen.getByText("TanaFit does not replace a doctor's opinion.")).toBeVisible();
    expect(window.location.hash).toBe('#/benvenuto');
  });

  it('also redirects when only the age is missing', async () => {
    useAppStore.setState((s) => ({
      state: {
        ...s.state,
        fitnessTest: { date: TEST_TODAY, push: null, chairStand: null, bridge: null, plank: null },
      },
    }));
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Welcome to TanaFit' })).toBeVisible();
  });

  it('keeps the settings reachable', async () => {
    navigate({ name: 'settings' }, { replace: true });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeVisible();
  });

  it('asks for the age: Next stays enabled but explains what is missing', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const next = screen.getByRole('button', { name: 'Next' });
    expect(next).toBeEnabled();
    await userEvent.click(next);
    expect(screen.getByText(/Enter your age/)).toBeVisible();
    expect(state().profile.age).toBeNull();
  });

  it('asks the age before the safety questions', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    expect(state().profile.age).toBe(30);
    expect(screen.getByText('Question 1 of 6')).toBeVisible();
  });

  it('asks the equipment and the days after the age, starting with no equipment', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    expect(screen.getByRole('heading', { name: 'Equipment and days' })).toBeVisible();
    expect(Object.values(state().equipment).some(Boolean)).toBe(false);
    for (const box of screen.getAllByRole('checkbox', { name: /bar|Dumbbells/ }))
      expect(box).not.toBeChecked();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Pull-up bar' }));
    expect(state().equipment.bar).toBe(true);
    await click('Next');
    expect(screen.getByText('Question 1 of 6')).toBeVisible();
  });

  it('does not skip the safety questions when asked for the test directly', () => {
    useAppStore.setState((s) => ({
      state: { ...s.state, profile: { ...s.state.profile, age: 30 } },
    }));
    navigate({ name: 'benvenuto', step: 'test' }, { replace: true });
    render(<App />);
    expect(screen.getByText('Question 1 of 6')).toBeVisible();
    expect(state().fitnessTest).toBeNull();
  });

  it('under 14 shows "Use it with a parent" and saves the confirmation', async () => {
    render(<App />);
    await enterAge('13');
    await click('Next');
    expect(screen.getByRole('heading', { name: 'Use it with a parent' })).toBeVisible();
    expect(state().minorAck).toBeNull();
    await click('A parent is with me');
    await passSetup();
    expect(state().minorAck).toBe(TEST_TODAY);
    expect(screen.getByText('Question 1 of 6')).toBeVisible();
  });

  it('shows the 6 questions one per screen, with Back', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    for (let n = 1; n <= 6; n++) {
      expect(screen.getByText(`Question ${n} of 6`)).toBeVisible();
      if (n === 2) {
        await click('Back');
        expect(screen.getByText('Question 1 of 6')).toBeVisible();
        await click('No');
      }
      await click('No');
    }
    expect(state().safety).toEqual({ flagged: false, date: TEST_TODAY });
    expect(screen.getByText('Test 1 of 4')).toBeVisible();
  });

  it('asks the pregnancy question only to women: 7 questions, numbered correctly', async () => {
    render(<App />);
    await enterAge('30');
    await userEvent.click(screen.getByRole('radio', { name: 'Female' }));
    await click('Next');
    await passSetup();
    for (let n = 1; n <= 7; n++) {
      expect(screen.getByText(`Question ${n} of 7`)).toBeVisible();
      const pregnancy = /pregnant/i.test(
        screen.getByRole('heading', { level: 2 }).textContent ?? '',
      );
      expect(pregnancy).toBe(n === 6);
      await click('No');
    }
    expect(state().safety).toEqual({ flagged: false, date: TEST_TODAY });
  });

  it('never asks the pregnancy question to a man', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    for (let n = 1; n <= 6; n++) {
      expect(screen.getByRole('heading', { level: 2 }).textContent).not.toMatch(/pregnant/i);
      await click('No');
    }
    expect(screen.getByText('Test 1 of 4')).toBeVisible();
  });

  it('a Yes blocks the plan, skips the test and offers to redo the questions', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    await answerSafety(['No', 'No', 'Yes']);
    expect(
      screen.getByRole('heading', { name: 'Before you start, talk to your doctor' }),
    ).toBeVisible();
    expect(state().safety).toEqual({ flagged: true, date: TEST_TODAY });
    expect(state().fitnessTest).toBeNull();
    expect(screen.queryByText(/Test 1 of 4/)).toBeNull();
    // Other screens give way to this one.
    act(() => navigate({ name: 'plan' }, { replace: true }));
    expect(
      await screen.findByRole('heading', { name: 'Before you start, talk to your doctor' }),
    ).toBeVisible();

    await click('Redo the questions');
    expect(screen.getByText('Question 1 of 6')).toBeVisible();
    await answerSafety(ALL_NO);
    expect(state().safety?.flagged).toBe(false);
  });

  it('lets a flagged user reach the light stretching, and nothing else but the settings', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    await answerSafety(['No', 'No', 'Yes']);
    expect(screen.getByText(/only light stretching is available/)).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Do the light stretching' }));
    expect(await screen.findByRole('heading', { name: 'Stretching only' })).toBeVisible();
    expect(window.location.hash).toBe('#/stretching');
    // The plan is still closed.
    act(() => navigate({ name: 'progress' }, { replace: true }));
    expect(
      await screen.findByRole('heading', { name: 'Before you start, talk to your doctor' }),
    ).toBeVisible();
  });

  describe('stretching-only route during the first launch', () => {
    const flagged = (age: number | null, minorAck: string | null) =>
      useAppStore.setState((s) => ({
        state: {
          ...s.state,
          profile: { ...s.state.profile, age },
          safety: { flagged: true, date: TEST_TODAY },
          minorAck,
        },
      }));

    it('is not reachable without the age', async () => {
      flagged(null, null);
      navigate({ name: 'stretching' }, { replace: true });
      render(<App />);
      expect(await screen.findByRole('heading', { name: 'Welcome to TanaFit' })).toBeVisible();
      expect(window.location.hash).toBe('#/benvenuto');
    });

    it('is not reachable for an under-14 without the parent confirmation', async () => {
      flagged(12, null);
      navigate({ name: 'stretching' }, { replace: true });
      render(<App />);
      await vi.waitFor(() => expect(window.location.hash).toBe('#/benvenuto'));
      expect(screen.queryByRole('heading', { name: 'Stretching only' })).toBeNull();
    });

    it('is reachable for a flagged user who completed the age and the confirmation', async () => {
      flagged(12, TEST_TODAY);
      navigate({ name: 'stretching' }, { replace: true });
      render(<App />);
      expect(await screen.findByRole('heading', { name: 'Stretching only' })).toBeVisible();
      expect(window.location.hash).toBe('#/stretching');
    });
  });

  it('runs the four tests in order and saves the result with the levels', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    await answerSafety(ALL_NO);

    expect(screen.getByText('Test 1 of 4')).toBeVisible(); // no bar: no pull-up test
    // 1. push-ups: 0 on the floor invites to retry on the knees; the best attempt is kept.
    expect(screen.getByRole('heading', { name: 'Push-ups' })).toBeVisible();
    expect(screen.getByText(/Stop if you feel pain or your technique gets worse/)).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'On the floor' }));
    await click('Next');
    expect(screen.getByText(/Zero on the floor/)).toBeVisible();
    await click('Try again on the knees');
    for (let i = 0; i < 8; i++) await click('One more');
    await click('Next');

    // 2. chair stand: skipped (level 0).
    expect(screen.getByRole('heading', { name: 'Chair stands' })).toBeVisible();
    await click('Skip this test');

    // 3. bridge: 10.
    expect(screen.getByRole('heading', { name: 'Glute bridge' })).toBeVisible();
    for (let i = 0; i < 10; i++) await click('One more');
    await click('Next');

    // 4. plank: skipped.
    expect(screen.getByRole('heading', { name: 'Plank' })).toBeVisible();
    await click('Skip this test');

    expect(await screen.findByText('Saved')).toBeVisible();
    expect(state().fitnessTest).toEqual({
      date: TEST_TODAY,
      push: { variant: 'knees', reps: 8 },
      chairStand: null,
      bridge: 10,
      plank: null,
    });
    expect(state().profile.levels).toEqual({ push: 1, pull: 0, legs: 0, posterior: 1, core: 0 });
  });

  it('on the wall with 20 or more proposes the knees and keeps the better result', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    await answerSafety(ALL_NO);
    for (let i = 0; i < 20; i++) await click('One more');
    await click('Next');
    expect(screen.getByText(/Twenty or more on the wall/)).toBeVisible();
    await click('Try again on the knees');
    for (let i = 0; i < 10; i++) await click('One more');
    await click('Next');
    await click('Skip this test');
    await click('Skip this test');
    await click('Skip this test');
    await screen.findByText('Saved');
    // knees 10 (man: L1) beats the wall (L0)
    expect(state().fitnessTest?.push).toEqual({ variant: 'knees', reps: 10 });
  });

  it('lets the user keep the wall result without retrying', async () => {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    await answerSafety(ALL_NO);
    for (let i = 0; i < 20; i++) await click('One more');
    await click('Next');
    await click('Keep this result');
    await click('Skip this test');
    await click('Skip this test');
    await click('Skip this test');
    await screen.findByText('Saved');
    expect(state().fitnessTest?.push).toEqual({ variant: 'wall', reps: 20 });
  });

  it('a minor gets at most level 1 from the test', async () => {
    render(<App />);
    await enterAge('12');
    await click('Next');
    await click('A parent is with me');
    await passSetup();
    await answerSafety(ALL_NO);
    await userEvent.click(screen.getByRole('radio', { name: 'On the floor' }));
    for (let i = 0; i < 30; i++) await click('One more');
    await click('Next');
    await click('Skip this test');
    await click('Skip this test');
    await click('Skip this test');
    await screen.findByText('Saved');
    expect(state().profile.levels.push).toBe(1);
  });
});

describe('pull-up test (only with the bar)', () => {
  const withBar = () => {
    tickBar = true;
  };

  async function toPullStep() {
    render(<App />);
    await enterAge('30');
    await click('Next');
    await passSetup();
    await answerSafety(ALL_NO);
    expect(screen.getByText('Test 1 of 5')).toBeVisible();
    await click('Skip this test'); // push-ups
  }

  it('asks how many pull-ups and saves them with the pull level', async () => {
    withBar();
    await toPullStep();
    expect(screen.getByRole('heading', { name: 'Pull-ups' })).toBeVisible();
    for (let i = 0; i < 5; i++) await click('One more');
    await click('Next');
    await click('Skip this test'); // chair
    await click('Skip this test'); // bridge
    await click('Skip this test'); // plank
    await screen.findByText('Saved');
    expect(state().fitnessTest?.pull).toEqual({ variant: 'pullup', reps: 5 });
    expect(state().profile.levels.pull).toBe(2);
  });

  it('with zero pull-ups asks for inverted rows', async () => {
    withBar();
    await toPullStep();
    await click('Next'); // 0 pull-ups
    expect(screen.getByRole('heading', { name: 'Inverted row' })).toBeVisible();
    for (let i = 0; i < 6; i++) await click('One more');
    await click('Next');
    await click('Skip this test');
    await click('Skip this test');
    await click('Skip this test');
    await screen.findByText('Saved');
    expect(state().fitnessTest?.pull).toEqual({ variant: 'row', reps: 6 });
    expect(state().profile.levels.pull).toBe(1);
  });

  it('skipped, the pull stays push - 1', async () => {
    withBar();
    await toPullStep();
    await click('Skip this test');
    await click('Skip this test');
    await click('Skip this test');
    await click('Skip this test');
    await screen.findByText('Saved');
    expect(state().fitnessTest?.pull).toBeNull();
    expect(state().profile.levels.pull).toBe(0);
  });
});

describe('TimedTest', () => {
  afterEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) });
  });

  it('beeps at 3-2-1 and at the end, then asks for the repetitions', () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();
    render(<TimedTest seconds={30} mode="fixed" max={40} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    for (let i = 0; i < 33; i++) act(() => void vi.advanceTimersByTime(1000));
    // 3-2-1 before the start and 3-2-1 before the end
    expect(vi.mocked(beep).mock.calls.filter(([kind]) => kind === 'tick')).toHaveLength(6);
    expect(beep).toHaveBeenLastCalledWith('end');
    fireEvent.click(screen.getByRole('button', { name: 'One more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onConfirm).toHaveBeenCalledWith(1);
  });

  it('hold mode gives the seconds held when Stop is pressed', () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();
    render(<TimedTest seconds={60} mode="hold" max={60} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    for (let i = 0; i < 23; i++) act(() => void vi.advanceTimersByTime(1000));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onConfirm).toHaveBeenCalledWith(20);
  });
});

describe('retest reminder', () => {
  const test = { date: '2026-10-01' } as const;
  const schedule = { start: '2026-10-05', weeks: 4 };

  it('is due 6 weeks after the test or at the end of the block', () => {
    expect(retestDue(null, schedule, '2027-01-01')).toBe(false);
    expect(retestDue(test, schedule, '2026-10-20')).toBe(false);
    expect(retestDue(test, schedule, '2026-11-12')).toBe(true); // 42 days
    expect(retestDue({ date: '2026-10-20' }, { start: '2026-10-05', weeks: 8 }, '2026-11-20')).toBe(
      false,
    );
    expect(retestDue({ date: '2026-11-10' }, schedule, '2026-11-20')).toBe(false); // test after the block end
    expect(retestDue({ date: '2026-10-06' }, schedule, '2026-11-02')).toBe(true); // block over
  });

  it('shows a dismissible banner that links to the test', async () => {
    useAppStore.setState((s) => ({
      state: {
        ...s.state,
        schedule: { ...s.state.schedule, ...schedule },
        fitnessTest: {
          date: '2026-08-20',
          push: null,
          chairStand: null,
          bridge: null,
          plank: null,
        },
      },
    }));
    render(<RetestReminder />);
    expect(screen.getByRole('link', { name: 'Redo the test' })).toHaveAttribute(
      'href',
      '#/benvenuto?step=test',
    );
    await click('Not now');
    expect(screen.queryByText('Do you want to redo the test?')).toBeNull();
  });
});

import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { i18n } from '@/i18n';
import VARIANTS from '@/social/variants.it.json';
import { actions, useAppStore } from '@/store';

import { PlanScreen } from './PlanScreen';

const store = () => useAppStore.getState();

// The tests run on Wednesday 2026-10-14; the sample plan starts on Monday 2026-10-19.
describe('PlanScreen', () => {
  it('labels the sample plan and points to the profile and to Edit plan', () => {
    render(<PlanScreen />);
    expect(screen.getByText('This is a sample plan.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter my details' })).toHaveAttribute(
      'href',
      '#/profilo',
    );
    expect(screen.getByRole('link', { name: 'Dumbbells and days' })).toHaveAttribute(
      'href',
      '#/modifica',
    );
  });

  it('opens the plan editing screen with Edit plan', () => {
    render(<PlanScreen />);
    expect(screen.getByRole('link', { name: 'Edit plan' })).toHaveAttribute('href', '#/modifica');
  });

  it('explains that a plan made mid-week starts on the next Monday', () => {
    render(<PlanScreen />);
    expect(screen.getByText(/^The plan starts on Monday Oct 19/)).toBeVisible();
  });

  it('says nothing about the start once the plan has begun', () => {
    actions.setPlanShape({ start: '2026-10-12' });
    render(<PlanScreen />);
    expect(screen.queryByText(/^The plan starts on Monday/)).toBeNull();
  });

  it('offers to restore a backup from another phone', () => {
    render(<PlanScreen />);
    expect(
      screen.getByRole('link', {
        name: 'I already have TanaFit on another phone: restore a backup',
      }),
    ).toHaveAttribute('href', '#/settings');
  });

  it('drops the sample label once the user has entered something', () => {
    actions.setProfile({ age: 35 });
    render(<PlanScreen />);
    expect(screen.queryByText('This is a sample plan.')).not.toBeInTheDocument();
  });

  it('shows the photo of every exercise of the next session when the row has room', () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 480 } as DOMRect);
    render(<PlanScreen />);
    const hero = screen.getByRole('region', { name: 'Full body A' });
    expect(within(hero).getAllByRole('img')).toHaveLength(6);
    expect(hero).not.toHaveTextContent('+');
    rect.mockRestore();
  });

  it('presents the next session with its focus, gear, size and a way to start it', () => {
    render(<PlanScreen />);
    const hero = screen.getByRole('region', { name: 'Full body A' });
    expect(within(hero).getByRole('heading', { level: 1 })).toHaveTextContent('Full body A');
    expect(hero).toHaveTextContent('Mon, Oct 19 · week 1 · Easy start');
    expect(hero).toHaveTextContent('3 in reserve');
    expect(hero).toHaveTextContent('Squat & chest press focus · dumbbells, bench');
    expect(
      within(hero)
        .getAllByRole('img')
        .map((img) => img.getAttribute('alt')),
    ).toEqual([
      'Dumbbell Goblet Squat',
      'Dumbbell Bench Press',
      'One-Arm Dumbbell Row',
      'Dumbbell Romanian Deadlift',
    ]);
    expect(hero).toHaveTextContent('+2');
    for (const [value, label] of [
      ['6', 'exercises'],
      ['14', 'working sets'],
      ['35′', 'with rest'],
    ]) {
      expect(within(hero).getByText(label!).previousElementSibling).toHaveTextContent(value!);
    }
    expect(within(hero).getByRole('link', { name: 'Start workout' })).toHaveAttribute(
      'href',
      '#/allenamento/2026-10-19',
    );
  });

  it('links to the stretching-only routine, next to the cardio one', () => {
    render(<PlanScreen />);
    expect(screen.getByRole('link', { name: 'Stretching only' })).toHaveAttribute(
      'href',
      '#/stretching',
    );
  });

  it('offers to continue a session that was started', () => {
    useAppStore.setState({ setLogs: { '2026-10-19': { Goblet_Squat: [10] } } });
    render(<PlanScreen />);
    expect(screen.getByRole('link', { name: 'Continue workout' })).toBeInTheDocument();
  });

  it('shows where the user is in the block', () => {
    render(<PlanScreen />);
    const block = screen.getByRole('region', { name: 'Block 1 · 4 weeks' });
    expect(block).toHaveTextContent('0 / 12 done');
    const weeks = within(block).getAllByRole('listitem');
    expect(weeks.map((week) => week.textContent)).toEqual(['Start', 'Full', 'Hardest', 'Light']);
    expect(weeks[0]).toHaveAttribute('aria-current', 'step');
    expect(weeks[0]).toHaveAccessibleName('Week 1, Start: 0 of 3 sessions done');
  });

  it('shows the current week with today and the training days', () => {
    // Monday of the first plan week.
    vi.setSystemTime(new Date(2026, 9, 19, 12));
    render(<PlanScreen />);
    const strip = screen.getByRole('list', { name: 'This week' });
    const days = within(strip).getAllByRole('listitem');
    expect(days).toHaveLength(7);
    expect(within(strip).getByRole('link', { name: 'Mon, Oct 19: Full body A' })).toHaveAttribute(
      'aria-current',
      'date',
    );
    expect(within(strip).getAllByRole('link')).toHaveLength(3);
    expect(within(strip).getByLabelText('Tue, Oct 20: rest day')).toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });

  it('lists every week with its phase and sessions', () => {
    render(<PlanScreen />);
    const week = (n: number) => screen.getByRole('region', { name: `Week ${n}` });
    expect(week(1)).toHaveTextContent('Easy start · 3 in reserve');
    expect(week(2)).toHaveTextContent('Full training · 2 in reserve');
    expect(week(3)).toHaveTextContent('Hardest week · 1 in reserve');
    expect(week(4)).toHaveTextContent('Light week · fewer sets, lighter weights');

    const sessions = within(week(1)).getAllByRole('link');
    expect(sessions).toHaveLength(3);
    expect(sessions[0]).toHaveAttribute('href', '#/session/2026-10-19');
    expect(sessions[0]).toHaveTextContent('Full body A');
    expect(sessions[0]).toHaveTextContent('6 exercises · 14 sets · ~35 min');
    expect(within(week(4)).getAllByRole('link')[0]).toHaveTextContent('6 exercises · 12 sets');
  });

  it('ticks a session off, records it and moves on to the next one', async () => {
    render(<PlanScreen />);
    const tick = screen.getByRole('checkbox', {
      name: 'Mark “Full body A” on Mon, Oct 19 as done',
    });
    await userEvent.click(tick);

    expect(tick).toBeChecked();
    expect(store().state.done).toEqual({ '2026-10-19': true });
    expect(store().history).toHaveLength(6);
    expect(screen.getByRole('region', { name: 'Block 1 · 4 weeks' })).toHaveTextContent(
      '1 / 12 done',
    );
    expect(screen.getByRole('region', { name: 'Full body B' })).toHaveTextContent('Wed, Oct 21');

    await userEvent.click(tick);
    expect(store().state.done).toEqual({});
    expect(store().history).toEqual([]);
  });

  it('shows how far a started session is', () => {
    useAppStore.setState({ setLogs: { '2026-10-19': { Goblet_Squat: [10, 10] } } });
    render(<PlanScreen />);
    expect(screen.getAllByRole('link', { name: /Full body A/ })[0]).toHaveTextContent(
      '2 of 14 sets · 6 exercises',
    );
  });

  it('starts the next block only after a confirmation', async () => {
    render(<PlanScreen />);
    const panel = screen.getByRole('region', { name: 'Next block' });
    expect(panel).toHaveTextContent('Press the button when you finish this block.');
    expect(panel).toHaveTextContent(
      'A new plan for 4 weeks will start on the first Monday after Fri, Nov 13',
    );

    await userEvent.click(within(panel).getByRole('button', { name: 'Start the next block' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Cancel' }));
    expect(store().state.block).toBe(1);

    await userEvent.click(within(panel).getByRole('button', { name: 'Start the next block' }));
    await userEvent.click(within(panel).getByRole('button', { name: 'Yes, start block 2' }));

    expect(store().state.block).toBe(2);
    expect(store().state.schedule.start).toBe('2026-11-16');
    expect(screen.getByRole('region', { name: 'Block 2 · 4 weeks' })).toBeInTheDocument();
  });

  it('says when the block is complete', () => {
    const { sessions } = { sessions: Array.from({ length: 28 }, (_, i) => i) };
    const done = Object.fromEntries(
      sessions.map((i) => {
        const date = new Date(Date.UTC(2026, 9, 19 + i)).toISOString().slice(0, 10);
        return [date, true as const];
      }),
    );
    useAppStore.setState({ state: { ...store().state, done } });
    render(<PlanScreen />);

    expect(screen.getByRole('region', { name: 'Block complete' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Next block' })).toHaveTextContent(
      'This block is over.',
    );
  });

  it('shows the planned weekly volume with a link to the muscle map', () => {
    render(<PlanScreen />);
    const volume = screen.getByRole('region', { name: 'This week’s load' });
    expect(volume).toHaveTextContent('10–20 sets, the optimal range for the “muscle gain” goal');
    const rows = within(volume).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Shoulders');
    expect(rows[0]).toHaveTextContent('13');
    expect(within(volume).getByRole('link', { name: 'Muscle map →' })).toHaveAttribute(
      'href',
      '#/exercises?mode=plan',
    );
  });

  it('asks for a training day when the plan is empty', () => {
    for (const day of [0, 2, 4]) actions.toggleTrainingDay(day);
    render(<PlanScreen />);
    expect(screen.getByText(/Pick at least one training day/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Next block' })).not.toBeInTheDocument();
  });

  it('is fully translated to Italian', async () => {
    await i18n.changeLanguage('it');
    render(<PlanScreen />);
    const hero = screen.getByRole('region', { name: 'Total body A' });
    expect(hero).toHaveTextContent('settimana 1 · Partenza leggera');
    expect(hero).toHaveTextContent('3 di riserva');
    expect(hero).toHaveTextContent('Focus su squat e distensioni per il petto · manubri, panca');
    expect(within(hero).getByText('serie di lavoro').previousElementSibling).toHaveTextContent(
      '14',
    );
    expect(within(hero).getByRole('link', { name: "Inizia l'allenamento" })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Blocco 1 · 4 settimane' })).toHaveTextContent(
      '0 / 12 fatte',
    );
    expect(screen.getByRole('region', { name: 'Settimana 4' })).toHaveTextContent(
      'Settimana leggera · meno serie, pesi più leggeri',
    );
    expect(screen.getAllByText(/6 esercizi · 14 serie · ~35 min/)[0]).toBeInTheDocument();
  });
});

describe('PlanScreen: missed sessions', () => {
  // Thursday of the first plan week: Monday's and Wednesday's sessions were missed.
  const thursday = new Date(2026, 9, 22, 12);

  it('offers to do the first missed session today or to skip it', async () => {
    vi.setSystemTime(thursday);
    render(<PlanScreen />);
    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent('You missed “Full body A” on Mon, Oct 19.');
    expect(banner).toHaveTextContent('the remaining sessions (11) then move 3 days forward');
    expect(within(banner).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '#/session/2026-10-19',
    );
    expect(screen.getAllByText('missed')).toHaveLength(2);

    await userEvent.click(within(banner).getByRole('button', { name: 'Skip' }));
    expect(store().state.skipped).toEqual({ '2026-10-19': true });
    expect(screen.getByRole('status')).toHaveTextContent(
      'You missed “Full body B” on Wed, Oct 21.',
    );
    expect(screen.getByText('skipped')).toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });

  it('moves the plan when the session is done today', async () => {
    vi.setSystemTime(thursday);
    render(<PlanScreen />);
    await userEvent.click(screen.getByRole('button', { name: 'Do it today' }));

    expect(store().state.shifts).toEqual([{ at: '2026-10-19', days: 3 }]);
    expect(window.location.hash).toBe('#/session/2026-10-19');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getAllByText('moved').length).toBeGreaterThan(0);
    expect(screen.getByRole('region', { name: 'Full body A' })).toHaveTextContent('Today');
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });
});

describe('PlanScreen: workout in progress', () => {
  it('shows a way back to the running workout and a link to cardio', () => {
    render(<PlanScreen />);
    expect(screen.queryByText('Workout in progress')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cardio' })).toHaveAttribute('href', '#/cardio');

    act(() => actions.startWorkout({ kind: 'cardio', activity: 'run' }, Date.now()));
    expect(screen.getByText('Workout in progress')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go back' })).toHaveAttribute('href', '#/cardio');
  });
});

describe('PlanScreen: weekly summary', () => {
  const run = (date: string) => ({
    id: `c:${date}`,
    kind: 'cardio' as const,
    date,
    startedAt: Date.parse(`${date}T10:00:00`),
    minutes: 30,
    activity: 'run' as const,
    rpe: 5,
    kcal: 120,
  });
  const banner = () => screen.queryByText('Weekly summary.');

  it('is offered on Sunday evening for the current week', () => {
    vi.setSystemTime(new Date(2026, 9, 18, 19));
    useAppStore.setState({ workouts: [run('2026-10-13')] });
    render(<PlanScreen />);
    expect(banner()).toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });

  it('is not offered to someone who has never trained', () => {
    vi.setSystemTime(new Date(2026, 9, 19, 10));
    render(<PlanScreen />);
    expect(banner()).not.toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });

  it('is not offered on Sunday before 18:00', () => {
    vi.setSystemTime(new Date(2026, 9, 18, 17));
    render(<PlanScreen />);
    expect(banner()).not.toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });

  it('is offered on Monday for the week just ended, with its count', async () => {
    vi.setSystemTime(new Date(2026, 9, 19, 10));
    actions.setSocial({ displayName: 'Anna' });
    useAppStore.setState({
      workouts: [run('2026-10-13'), run('2026-10-15'), run('2026-10-17'), run('2026-10-19')],
    });
    // Draw a variant that starts with the count, so the text right after the dialog title
    // is "3 sessioni…": the count must still be found as a word.
    const index = VARIANTS.weeklyMid.findIndex((variant) => variant.startsWith('{conteggio}'));
    const random = vi
      .spyOn(Math, 'random')
      .mockReturnValue((index + 0.5) / VARIANTS.weeklyMid.length);
    render(<PlanScreen />);
    expect(banner()).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Prepare the message' }));
    expect(within(screen.getByRole('dialog')).getByText(/\b3\b/, { selector: 'p' })).toBeVisible();
    random.mockRestore();
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });

  it('is not offered again once sent for that week', () => {
    vi.setSystemTime(new Date(2026, 9, 19, 10));
    useAppStore.setState({ workouts: [run('2026-10-13')] });
    actions.markShared('weeklyMid', 0, '2026-10-12');
    render(<PlanScreen />);
    expect(banner()).not.toBeInTheDocument();
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });
});

describe('PlanScreen: the Today card', () => {
  const card = () => screen.getByRole('heading', { level: 1 }).closest('section')!;
  const atEnd = () => vi.setSystemTime(new Date(2026, 9, 14, 12));

  it('says what to do today, with duration and number of exercises', () => {
    vi.setSystemTime(new Date(2026, 9, 19, 12));
    render(<PlanScreen />);
    expect(card()).toHaveTextContent('Today: Full body A, 35 min, 6 exercises');
    atEnd();
  });

  it('shows the next session with its date when nothing is planned today', () => {
    render(<PlanScreen />);
    expect(card()).toHaveTextContent('Next: Full body A, Mon, Oct 19, 35 min, 6 exercises');
    // No other session in this week: nothing to change.
    expect(within(card()).queryByRole('button', { name: 'Change' })).not.toBeInTheDocument();
    expect(within(card()).getByRole('button', { name: 'See the full plan' })).toBeVisible();
  });

  it('lets the user start another session of this week today', async () => {
    vi.setSystemTime(new Date(2026, 9, 19, 12));
    render(<PlanScreen />);
    await userEvent.click(within(card()).getByRole('button', { name: 'Change' }));
    const choices = within(card()).getByRole('group', {
      name: 'Do another session of this week today',
    });
    const buttons = within(choices).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    await userEvent.click(buttons[1]!);
    expect(window.location.hash).toBe('#/allenamento/2026-10-23');
    // A session still to come: the plan does not move.
    expect(store().state.shifts).toEqual([]);
    atEnd();
  });

  it('moves a missed session of this week to today, as the missed banner does', async () => {
    vi.setSystemTime(new Date(2026, 9, 21, 12));
    render(<PlanScreen />);
    await userEvent.click(within(card()).getByRole('button', { name: 'Change' }));
    const choices = within(card()).getByRole('group', {
      name: 'Do another session of this week today',
    });
    await userEvent.click(within(choices).getAllByRole('button')[0]!);
    expect(store().state.shifts).toEqual([{ at: '2026-10-19', days: 2 }]);
    expect(window.location.hash).toBe('#/allenamento/2026-10-19');
    atEnd();
  });

  it('does not offer another session today when one was already done today', () => {
    vi.setSystemTime(new Date(2026, 9, 19, 12));
    actions.toggleSessionDone('2026-10-19');
    render(<PlanScreen />);
    expect(within(card()).queryByRole('button', { name: 'Change' })).not.toBeInTheDocument();
    expect(within(card()).getByRole('button', { name: 'See the full plan' })).toBeVisible();
    atEnd();
  });

  it('does not offer sessions already done', async () => {
    vi.setSystemTime(new Date(2026, 9, 19, 12));
    actions.toggleSessionDone('2026-10-21');
    render(<PlanScreen />);
    await userEvent.click(within(card()).getByRole('button', { name: 'Change' }));
    expect(
      within(within(card()).getByRole('group', { name: /another session/ })).getAllByRole('button'),
    ).toHaveLength(1);
    atEnd();
  });
});

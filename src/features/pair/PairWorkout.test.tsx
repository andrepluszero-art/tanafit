import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { navigate } from '@/lib/router';
import {
  actions,
  actionsFor,
  addPartner,
  applyPatchFor,
  derivePlan,
  type Person,
  setPairDays,
  useAppStore,
} from '@/store';
import { TEST_TODAY } from '@/test/setup';

import { PairWorkoutScreen } from './PairWorkoutScreen';
import { pairSlots, turnsOf } from './turns';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), chime: vi.fn() }));

// Wednesday 2026-10-14. Andrea (intermediate) and Giulia (beginner) share the session of the day:
//   slot 0  Andrea 3 sets, Giulia 2   slot 1-3  2 sets each   slot 4  Andrea 3, Giulia 2
//   slot 5  only Andrea (2 sets, timed). Rest after a set: 105 s (70 s for slots 2 and 5).
const ID = '2026-10-14';
const get = () => useAppStore.getState();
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
let events: string[] = [];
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

function addReadyPartner(age = 28) {
  addPartner('Giulia', TEST_TODAY);
  applyPatchFor('p2', ({ state }) => ({
    state: {
      ...state,
      setupDone: true,
      fitnessTest: { date: TEST_TODAY, push: null, chairStand: null, bridge: null, plank: null },
      safety: { flagged: false, date: TEST_TODAY },
      profile: {
        ...state.profile,
        age,
        sex: 'female',
        levels: { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 },
      },
    },
  }));
  setPairDays([2], [0, 2, 4]);
}

const turns = () => {
  const mine = derivePlan(get().state).plan.sessions.find((s) => s.id === ID)!;
  const theirs = derivePlan(get().partner!.state).plan.sessions.find((s) => s.id === ID)!;
  return turnsOf(pairSlots(mine, theirs));
};

/** Logs every set of the session as planned, except the last `keep` turns. */
function logAllBut(keep: number) {
  const all = turns();
  for (const turn of all.slice(0, all.length - keep)) {
    const p = turn.item.prescription;
    actionsFor(turn.person).logSet(
      ID,
      turn.item.exerciseId,
      turn.set,
      p.type === 'timed' ? p.seconds : p.reps,
    );
  }
}

const logsOf = (person: Person) =>
  (person === 'p2' ? get().partner!.setLogs : get().setLogs)[ID] ?? {};
const count = (person: Person) =>
  Object.values(logsOf(person))
    .flat()
    .filter((v) => v !== null).length;

/** Gets past the hold countdown of a timed set, if there is one. */
function holdIfTimed() {
  if (screen.queryByRole('button', { name: 'Go' })) {
    click('Go');
    for (let i = 0; i < 120 && !screen.queryByRole('button', { name: /^Held it all \(/ }); i++)
      advance(1);
  }
}
const doSet = () => {
  holdIfTimed();
  click(/^(All done|Held it all) \(/);
};
const band = () => screen.getByText(/^Turn of$/).closest('p')!;

function begin() {
  render(<PairWorkoutScreen sessionId={ID} />);
  click('Skip the warm-up');
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 9, 14, 12, 0) });
  actions.setPlanShape({ start: '2026-10-12' });
  actions.setSocial({ displayName: 'Andrea' });
  addReadyPartner();
  navigate({ name: 'coppia', sessionId: ID }, { replace: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) });
  Reflect.deleteProperty(navigator, 'wakeLock');
});

describe('PairWorkoutScreen: start', () => {
  it('opens with the warm-up and starts both workouts at the first set, counting from the warm-up', () => {
    render(<PairWorkoutScreen sessionId={ID} />);
    expect(screen.getByRole('heading', { name: 'Pair workout' })).toBeVisible();
    const began = Date.now();
    click(/^Start the warm-up/);
    advance(60);
    expect(get().state.active).toBeNull();
    click('Skip the warm-up');
    expect(get().state.active).toMatchObject({ kind: 'strength', sessionId: ID, startedAt: began });
    expect(get().partner!.state.active).toMatchObject({ sessionId: ID, startedAt: began });
  });

  it('goes back to the plan when there is no active partner', () => {
    useAppStore.setState({ partner: null });
    const { container } = render(<PairWorkoutScreen sessionId={ID} />);
    expect(container).toBeEmptyDOMElement();
    expect(window.location.hash).toBe(`#/session/${ID}`);
  });

  it('locks the warm-up for both when the partner is a minor', () => {
    addPartnerAge(16);
    render(<PairWorkoutScreen sessionId={ID} />);
    expect(screen.queryByRole('button', { name: 'Skip the warm-up' })).not.toBeInTheDocument();
    expect(screen.getByText(/one of you is under 18/)).toBeVisible();
    click(/^Start the warm-up/);
    expect(screen.queryByRole('button', { name: 'Skip the warm-up' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });

  it('plays the warm-up of an adult and a 16-year-old to the first turn', () => {
    addPartnerAge(16);
    render(<PairWorkoutScreen sessionId={ID} />);
    click(/^Start the warm-up/);
    for (let i = 0; i < 600 && !screen.queryByRole('button', { name: "Done, let's go" }); i++) {
      advance(1);
    }
    advance(20);
    click("Done, let's go");
    expect(within(band()).getByText('Andrea')).toBeVisible();
    expect(get().partner!.state.active).not.toBeNull();
    doSet();
    expect(within(band()).getByText('Giulia')).toBeVisible();
    expect(count('p2')).toBe(0);
    doSet();
    expect(count('p2')).toBe(1);
    expect(count('me')).toBe(1);
  });
});

function addPartnerAge(age: number) {
  applyPatchFor('p2', ({ state }) => ({
    state: { ...state, profile: { ...state.profile, age } },
  }));
}

describe('PairWorkoutScreen: countdown', () => {
  it('announces the person and the set before the 3-2-1-go of a timed turn', () => {
    class FakeUtterance {
      constructor(public text: string) {}
    }
    const spoken: string[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    vi.stubGlobal('speechSynthesis', {
      cancel: () => undefined,
      speak: (u: FakeUtterance) => spoken.push(u.text),
      getVoices: () => [],
    });
    begin();
    for (let i = 0; i < 40 && !screen.queryByRole('button', { name: 'Go' }); i++) {
      if (screen.queryByRole('timer')) advance(120);
      else click(/^(All done|Held it all) \(/);
    }
    const before = spoken.length;
    expect(spoken.at(-1)).toMatch(/^\w+'s turn, set \d of \d\. .+ \d+ seconds\./);
    click('Go');
    // the numbers wait for the voice to finish the announcement
    for (let i = 0; i < 20 && spoken.at(-1) !== 'Go'; i++) advance(1);
    expect(spoken.slice(before)).toEqual(['3', '2', '1', 'Go']);
  });
});

describe('PairWorkoutScreen: fewer', () => {
  it('logs the tapped number for the person whose turn it is', () => {
    begin();
    doSet(); // Andrea
    expect(within(band()).getByText('Giulia')).toBeVisible();
    click('I did fewer');
    click('1');
    expect(count('p2')).toBe(1);
    expect(Object.values(logsOf('p2')).flat()).toContain(1);
    expect(Object.values(logsOf('me')).flat()).not.toContain(1);
  });
});

describe('PairWorkoutScreen: turns', () => {
  it('alternates set by set, with the band, the name, the initial and "Next:"', () => {
    begin();
    expect(within(band()).getByText('Andrea')).toBeVisible();
    expect(within(band()).getByText('A')).toBeVisible();
    expect(screen.getByText('Set 1 of 3')).toBeVisible();
    expect(screen.getByText('Next: Giulia, set 1 of 2')).toBeVisible();

    doSet();
    expect(within(band()).getByText('Giulia')).toBeVisible();
    expect(within(band()).getByText('G')).toBeVisible();
    expect(screen.getByText('Set 1 of 2')).toBeVisible();
    expect(screen.getByText('Next: Andrea, Arnold Press')).toBeVisible();
  });

  it('logs each set for the person whose turn it is', () => {
    begin();
    doSet();
    expect(count('me')).toBe(1);
    expect(count('p2')).toBe(0);
    doSet();
    expect(count('me')).toBe(1);
    expect(count('p2')).toBe(1);
    // The exercises are the partner's own variants, not the owner's.
    const mineIds = Object.keys(logsOf('me'));
    const theirIds = Object.keys(logsOf('p2'));
    expect(theirIds).not.toEqual(mineIds);
  });

  it('shows what is left of the rest of the one who goes again: one set is the other one rest', () => {
    begin();
    doSet(); // Andrea set 1 of the first exercise
    doSet(); // Giulia set 1: Andrea goes on with the second exercise, after the short switch of 30 s
    const timer = screen.getByRole('timer');
    expect(within(band()).getByText('Andrea')).toBeVisible();
    expect(within(timer).getByText('0:30')).toBeVisible();
    expect(within(timer).getByText('Next: Andrea, Arnold Press')).toBeVisible();
    advance(30);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Arnold Press' })).toBeVisible();
    expect(screen.getByText('Set 1 of 2')).toBeVisible();
  });

  it('counts the other set as rest: no timer when enough time went by', () => {
    begin();
    doSet();
    advance(20); // Andrea set 1 ends, Giulia does hers in 20 s
    doSet();
    // Andrea rested 20 s while Giulia did her set: 10 s are left of the 30, not the full switch
    expect(within(screen.getByRole('timer')).getByText('0:10')).toBeVisible();
  });

  it('measures the rest of the first exercise on the clock when the pair comes back to it', () => {
    begin();
    doSet(); // Andrea, first exercise, set 1 (time 0)
    doSet(); // Giulia, first exercise, set 1
    advance(30);
    doSet(); // Andrea, second exercise, set 1 (time 30 s)
    doSet(); // Giulia, second exercise, set 1
    // Back to Andrea's first exercise: 105 s of rest since his last set there, 30 s have passed
    expect(within(screen.getByRole('timer')).getByText('1:15')).toBeVisible();
  });

  it('goes in turns: A1 me, A1 partner, A2 me, A2 partner, then back to A1 me', () => {
    begin();
    const order: { who: string; name: string }[] = [];
    for (let i = 0; i < 6; i++) {
      order.push({
        who: within(band()).getByText(/^(Andrea|Giulia)$/).textContent,
        name: screen.getByRole('heading', { level: 1 }).textContent,
      });
      doSet();
      if (screen.queryByRole('timer')) advance(120);
    }
    expect(order.map((o) => o.who)).toEqual([
      'Andrea',
      'Giulia',
      'Andrea',
      'Giulia',
      'Andrea',
      'Giulia',
    ]);
    // Each person: first exercise, second exercise, first exercise again.
    expect(order[0]?.name).toBe(order[4]?.name);
    expect(order[1]?.name).toBe(order[5]?.name);
    expect(order[0]?.name).not.toBe(order[2]?.name);
  });

  it('lets the one with more sets carry on alone, with the normal rest', () => {
    begin();
    for (let i = 0; i < 8; i++) {
      doSet(); // A1 me, A1 partner, A2 me, A2 partner, twice
      if (screen.queryByRole('timer')) advance(120);
    }
    // Giulia has done her 2 sets of both exercises: Andrea's last squat set is alone
    expect(count('p2')).toBe(4);
    expect(screen.getByText('Set 3 of 3')).toBeVisible();
    expect(within(band()).getByText('Andrea')).toBeVisible();
    doSet();
    // The second exercise has no sets left: the full rest of the first, then the next pair
    expect(within(screen.getByRole('timer')).getByText('1:45')).toBeVisible();
    advance(105);
    expect(screen.getByText('Exercise 3 of 6', { selector: 'span' })).toBeVisible();
    expect(within(band()).getByText('Andrea')).toBeVisible();
  });

  it('does the last sets of a pair when the partner has none of the second exercise, and ends the workout', () => {
    logAllBut(4);
    begin();
    expect(screen.getByText('Exercise 5 of 6', { selector: 'span' })).toBeVisible();
    for (let i = 0; i < 200 && !screen.queryByRole('heading', { name: /^Done together!/ }); i++) {
      if (screen.queryByRole('timer')) advance(5);
      else doSet();
    }
    expect(screen.getByRole('heading', { name: /^Done together! \d+ min$/ })).toBeVisible();
  });

  it('lets one person skip an exercise after a failed set while the other goes on', () => {
    begin();
    click('I did fewer');
    click('0');
    expect(screen.getByRole('heading', { name: '0 reps: it happens' })).toBeVisible();
    expect(within(band()).getByText('Andrea')).toBeVisible();
    click('Skip the exercise');
    // Giulia goes on with her sets of the exercise; Andrea's are not asked, his next turn is the
    // other exercise of the pair
    expect(within(band()).getByText('Giulia')).toBeVisible();
    expect(screen.getByText('Set 1 of 2')).toBeVisible();
    doSet();
    advance(120);
    expect(within(band()).getByText('Andrea')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Arnold Press' })).toBeVisible();
    expect(
      Object.values(logsOf('me'))
        .flat()
        .filter((v) => v !== null),
    ).toHaveLength(0);
  });

  it('never records the last exercise a person skipped as done in their history', () => {
    // Giulia's last exercise is skipped while Andrea still has sets to do: her session only
    // closes at the end of the pair workout, with her own skipped list.
    const all = turns();
    const lastOfGiulia = all.filter((turn) => turn.person === 'p2').at(-1)!;
    const firstOfIt = all.find(
      (turn) => turn.person === 'p2' && turn.slot === lastOfGiulia.slot && turn.set === 0,
    )!;
    const left = all.length - all.indexOf(firstOfIt);
    logAllBut(left);
    begin();
    expect(within(band()).getByText('Giulia')).toBeVisible();
    click('I did fewer');
    click('0');
    click('Skip the exercise');
    for (let i = 0; i < 500 && !screen.queryByRole('heading', { name: /^Done together!/ }); i++) {
      if (screen.queryAllByRole('button', { name: /^(All done|Held it all|Go)/ }).length > 0)
        doSet();
      else advance(5);
    }
    expect(screen.getByRole('heading', { name: /^Done together!/ })).toBeVisible();
    expect(get().partner!.state.done[ID]).toBe(true);
    const theirs = get().partner!.history.filter((entry) => entry.sessionId === ID);
    expect(theirs.some((entry) => entry.exerciseId === lastOfGiulia.item.exerciseId)).toBe(false);
    expect(theirs.length).toBeGreaterThan(0);
  });

  it('saves both workouts with the same duration and marks both sessions done', () => {
    logAllBut(1);
    begin();
    advance(95);
    doSet();
    expect(get().state.done[ID]).toBe(true);
    expect(get().partner!.state.done[ID]).toBe(true);
    const a = get().workouts.find((w) => w.id === `s:${ID}`);
    const b = get().partner!.workouts.find((w) => w.id === `s:${ID}`);
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    expect(a!.minutes).toBe(b!.minutes);
    expect(a!.minutes).toBeGreaterThan(0);
    expect(get().state.active).toBeNull();
    expect(get().partner!.state.active).toBeNull();
  });
});

describe('PairWorkoutScreen: voice', () => {
  it('announces each turn with the name, and the usual cues', () => {
    installSpeech();
    begin();
    expect(said()).toContainEqual(expect.stringContaining("Andrea's turn, set 1 of 3."));
    expect(said().at(-1)).toMatch(/reps\./);
    doSet();
    expect(said()).toContainEqual(expect.stringContaining("Giulia's turn, set 1 of 2."));
  });

  it('announces in Italian: "Turno di Giulia, serie 1 di 2"', async () => {
    const { i18n } = await import('@/i18n');
    await i18n.changeLanguage('it');
    installSpeech();
    render(<PairWorkoutScreen sessionId={ID} />);
    click(/Salta il riscaldamento/);
    click(/^Fatte tutte/);
    expect(said()).toContainEqual(expect.stringContaining('Turno di Giulia, serie 1 di 2.'));
  });
});

describe('PairWorkoutScreen: resume', () => {
  it('picks up from the next open turn when both workouts are in progress', () => {
    const first = render(<PairWorkoutScreen sessionId={ID} />);
    click('Skip the warm-up');
    doSet();
    doSet();
    first.unmount();
    render(<PairWorkoutScreen sessionId={ID} />);
    expect(screen.getByRole('heading', { name: 'Workout in progress' })).toBeVisible();
    expect(screen.getByText(/Pick up from: Andrea, .*, set 1 of 2\./)).toBeVisible();
    click('Resume');
    expect(screen.getByText('Set 1 of 2')).toBeVisible();
  });

  it('does not start when the owner is in another workout', () => {
    actions.startWorkout({ kind: 'cardio', activity: 'run' }, Date.now());
    render(<PairWorkoutScreen sessionId={ID} />);
    expect(screen.getByText('Another workout is in progress.')).toBeVisible();
  });
});

describe('PairWorkoutScreen: end', () => {
  /** Plays the last set of the session after `minutes` of workout. */
  function finishAfter(minutes: number) {
    logAllBut(1);
    begin();
    act(() => void vi.advanceTimersByTime(minutes * 60_000));
    doSet();
  }
  const minutesInTitle = () =>
    Number(/\d+/.exec(screen.getByRole('heading', { name: /^Done together!/ }).textContent)?.[0]);

  it('shows one summary with a row per person: sets done of planned', () => {
    finishAfter(43);
    expect(minutesInTitle()).toBeGreaterThanOrEqual(43);
    expect(minutesInTitle()).toBeLessThanOrEqual(45);
    const andrea = screen.getByRole('region', { name: 'Andrea' });
    const giulia = screen.getByRole('region', { name: 'Giulia' });
    expect(within(andrea).getByText('17 of 17 sets')).toBeVisible();
    expect(within(giulia).getByText('10 of 10 sets')).toBeVisible();
    expect(within(giulia).getByText('G')).toBeVisible();
    expect(screen.getByText('Saved in both histories')).toBeVisible();
  });

  it('records the same duration for both and each one kcal with their own weight', () => {
    actions.setBodyWeight(100, TEST_TODAY);
    actionsFor('p2').setBodyWeight(50, TEST_TODAY);
    finishAfter(40);
    const a = get().workouts.find((w) => w.id === `s:${ID}`)!;
    const b = get().partner!.workouts.find((w) => w.id === `s:${ID}`)!;
    expect(a.minutes).toBe(minutesInTitle());
    expect(b.minutes).toBe(a.minutes);
    expect(a.kcal).toBeGreaterThan(0);
    expect(a.kcal!).toBeGreaterThan(b.kcal!);
    expect(a.startedAt).toBe(b.startedAt);
  });

  it('gives the partner no kcal while they have no weight, not the sample one', () => {
    expect(get().partner!.state.bodyWeights).toEqual([]);
    finishAfter(40);
    const a = get().workouts.find((w) => w.id === `s:${ID}`)!;
    const b = get().partner!.workouts.find((w) => w.id === `s:${ID}`)!;
    expect(a.kcal).toBeGreaterThan(0);
    expect(b.kcal).toBeNull();
  });

  it('keeps "Easy / Just right / Hard" personal: it rates only that person', () => {
    finishAfter(40);
    const giulia = within(screen.getByRole('group', { name: 'How was it for Giulia?' }));
    fireEvent.click(giulia.getByRole('button', { name: 'Hard' }));
    expect(get().partner!.state.endFeedback[ID]).toBe('hard');
    expect(get().state.endFeedback[ID]).toBeUndefined();
    expect(get().partner!.workouts.find((w) => w.id === `s:${ID}`)!.rpe).toBe(9);
    expect(get().workouts.find((w) => w.id === `s:${ID}`)!.rpe).toBeNull();
    const andrea = within(screen.getByRole('group', { name: 'How was it for Andrea?' }));
    fireEvent.click(andrea.getByRole('button', { name: 'Easy' }));
    expect(get().state.endFeedback[ID]).toBe('easy');
    expect(get().partner!.state.endFeedback[ID]).toBe('hard');
  });

  it('offers one shared cool-down, added to both workouts', () => {
    finishAfter(40);
    fireEvent.click(screen.getByRole('button', { name: 'Start the cool-down' }));
    const total = Number(screen.getByText(/^1 of \d+$/).textContent?.split(' of ')[1]);
    for (let i = 0; i < total; i++) {
      click("I'm ready"); // the preparation of every stretch: wait skipped, then 3, 2, 1
      advance(3);
      click('Next');
    }
    expect(screen.getByText('Cool-down done. Well done!')).toBeVisible();
    const a = get().workouts.find((w) => w.id === `s:${ID}`)!;
    const b = get().partner!.workouts.find((w) => w.id === `s:${ID}`)!;
    expect(a.coolDown).toBeDefined();
    expect(b.coolDown).toBe(a.coolDown);
    expect(b.minutes).toBe(a.minutes);
  });

  it('sends one couple message naming both people and the minutes', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    finishAfter(44);
    click('Share');
    const dialog = screen.getByRole('dialog');
    const text = within(dialog).getByText(/Andrea/).textContent ?? '';
    expect(text).toMatch(/Giulia/);
    expect(text).toContain(String(minutesInTitle()));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(share).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith({ text });
    expect(get().state.social.recent.pair).toHaveLength(1);
    expect(get().state.social.recent.finish).toBeUndefined();
  });
});

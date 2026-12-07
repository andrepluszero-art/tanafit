import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import type { EquipmentId } from '@/data';
import { i18n } from '@/i18n';
import { navigate } from '@/lib/router';
import { actions, CATALOG, derivePlan, flushStore, initStore, useAppStore } from '@/store';
import { createMemoryPersistence } from '@/store/persistence';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), chime: vi.fn() }));

/**
 * Acceptance walkthrough ("collaudo"): the whole app, as a brand-new Italian user, for four
 * profiles of spec v2 §6.6. Every step also checks that nothing is broken in what the user sees:
 * no console error or warning, no missing translation key, no raw `undefined`, `NaN`, `null`
 * or `{{placeholder}}` in the visible text.
 *
 * Not automated: the real device things (wake lock, sound, voice, vibration, the system share
 * sheet itself, the install prompt). The Settings screen is not driven by clicks for the
 * equipment and the schedule: the store actions it calls are used instead, after the first
 * launch (see the report of this walkthrough).
 */

const MONDAY = '2026-10-19';
const NEXT_DAY = '2026-10-20';
const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 0);

type PushTest = { variant: 'wall' | 'knees' | 'floor'; reps: number };
type Profile = {
  name: string;
  age: number;
  sex: 'male' | 'female';
  /** Equipment declared in the settings after the first launch (the default owns everything). */
  owns: readonly EquipmentId[];
  dumbbells?: number[];
  /** Weekdays, Monday = 0. */
  days: number[];
  minutes: number;
  test: {
    push: PushTest | null;
    pull: number | null;
    chair: number | null;
    bridge: number | null;
    plank: { variant: 'knees' | 'floor'; seconds: number } | null;
  };
  feedback: 'Facile' | 'Giusto' | 'Duro';
  shareName: string;
};

const PROFILES: Profile[] = [
  {
    name: 'Andrea: man, 22, dumbbells 3 and 10 kg, bar, no bench',
    age: 22,
    sex: 'male',
    owns: ['db', 'bar'],
    dumbbells: [3, 10],
    days: [0, 2, 4],
    minutes: 45,
    test: {
      push: { variant: 'floor', reps: 20 },
      pull: 5,
      chair: 20,
      bridge: 15,
      plank: { variant: 'floor', seconds: 60 },
    },
    feedback: 'Giusto',
    shareName: 'Andrea',
  },
  {
    name: 'Sedentary woman, 50, no equipment, 2 days of 30 minutes',
    age: 50,
    sex: 'female',
    owns: [],
    days: [0, 3],
    minutes: 30,
    test: {
      push: { variant: 'wall', reps: 5 },
      pull: null,
      chair: 8,
      bridge: 8,
      plank: { variant: 'knees', seconds: 15 },
    },
    feedback: 'Duro',
    shareName: 'Marta',
  },
  {
    name: 'Girl, 13, no equipment (with a parent, level 1 at most)',
    age: 13,
    sex: 'female',
    owns: [],
    days: [0, 3],
    minutes: 30,
    test: {
      push: { variant: 'knees', reps: 8 },
      pull: null,
      chair: 14,
      bridge: 12,
      plank: { variant: 'knees', seconds: 20 },
    },
    feedback: 'Facile',
    shareName: 'Giulia',
  },
  {
    name: 'Boy, 16, some dumbbells',
    age: 16,
    sex: 'male',
    owns: ['db'],
    dumbbells: [5, 10],
    days: [0, 2, 4],
    minutes: 45,
    test: {
      push: { variant: 'floor', reps: 10 },
      pull: null,
      chair: 16,
      bridge: 12,
      plank: { variant: 'floor', seconds: 40 },
    },
    feedback: 'Giusto',
    shareName: 'Luca',
  },
];

// ---------------------------------------------------------------------------------------------
// Collectors: everything the app complains about while a test runs.

let consoleCalls: string[] = [];
let missingKeys: string[] = [];
const options = i18n.options as {
  saveMissing?: boolean;
  saveMissingTo?: string;
  missingKeyHandler?: unknown;
};
const savedOptions = { ...options };

beforeAll(() => {
  options.saveMissing = true;
  options.saveMissingTo = 'all';
  options.missingKeyHandler = (_languages: unknown, _ns: unknown, key: string) => {
    missingKeys.push(key);
  };
});

afterAll(() => {
  options.saveMissing = savedOptions.saveMissing;
  options.saveMissingTo = savedOptions.saveMissingTo;
  options.missingKeyHandler = savedOptions.missingKeyHandler;
});

let persistence = createMemoryPersistence();

beforeEach(async () => {
  consoleCalls = [];
  missingKeys = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    consoleCalls.push(`error: ${args.map(String).join(' ')}`);
  });
  vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
    consoleCalls.push(`warn: ${args.map(String).join(' ')}`);
  });
  await i18n.changeLanguage('it');
  // A real first launch: a Monday, the sample profile (no age, no safety answers, no test).
  vi.useFakeTimers({ toFake: ['Date'], now: at(19, 12) });
  persistence = createMemoryPersistence();
  await initStore({ persistence, today: MONDAY });
  navigate({ name: 'plan' }, { replace: true });
  localStorage.clear();
});

afterEach(() => {
  navigate({ name: 'plan' }, { replace: true });
  vi.mocked(console.error).mockRestore();
  vi.mocked(console.warn).mockRestore();
  Reflect.deleteProperty(navigator, 'share');
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) });
});

// ---------------------------------------------------------------------------------------------
// Helpers

/** Full fake timers for countdowns; the clock continues from where it was. */
const fakeTimers = () => vi.useFakeTimers({ now: Date.now() });
/** Back to the setup of the suite: only the clock is fake, so lazy screens can load. */
const realTimers = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
const advance = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
/** One second at a time, like a real clock (the beeps and the 3-2-1 depend on the ticks). */
const wait = (seconds: number) => {
  for (let i = 0; i < seconds; i++) advance(1);
};

const BAD_TEXT = /\b(undefined|NaN|null)\b|\{\{|\}\}|\[object /;
// Something that looks like an i18n key shown as text (for example "workout.end.saved").
const KEY_LIKE = /(^|\s)[a-z][A-Za-z]+(\.[A-Za-z]+){1,}(\s|$)/;

/** The text nodes of the page, one per piece, so that neighbours do not glue together. */
function visibleText(): string {
  const pieces: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    pieces.push(node.textContent ?? '');
  return pieces.join(' ').replace(/\s+/g, ' ');
}

/** Fails on anything that looks broken in the visible text. */
function scan(where: string) {
  const text = visibleText();
  expect(text, `raw value in the text (${where})`).not.toMatch(BAD_TEXT);
  expect(text, `a key shown as text (${where})`).not.toMatch(KEY_LIKE);
  expect(missingKeys, `missing i18n key (${where})`).toEqual([]);
}

const click = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  scan(`after "${String(name)}"`);
};

/** The whole warm-up: the moves, then the light set. */
function warmUp() {
  click(/^Inizia il riscaldamento/);
  // A minor has no "Avanti": the moves run their whole time (fake timers needed then).
  for (let guard = 0; !screen.queryByRole('button', { name: 'Fatto, iniziamo' }); guard++) {
    // A loop that never ends would freeze the run: fail instead (timers must be fake here).
    if (guard > 200) throw new Error('warm-up never reached "Fatto, iniziamo"');
    if (screen.queryByRole('button', { name: 'Sono pronto' })) {
      click('Sono pronto'); // the preparation of each move: wait skipped, then 3, 2, 1
      advance(3);
    } else if (screen.queryByRole('button', { name: 'Avanti' })) click('Avanti');
    else advance(5);
  }
  if (screen.getByRole('button', { name: 'Fatto, iniziamo' }).hasAttribute('disabled')) advance(20);
  click('Fatto, iniziamo');
}
const clickTimes = (name: string, times: number) => {
  for (let i = 0; i < times; i++) fireEvent.click(screen.getByRole('button', { name }));
};
const state = () => useAppStore.getState().state;
const settle = () => act(async () => void (await Promise.resolve()));

// ---------------------------------------------------------------------------------------------
// First launch

async function firstLaunch(p: Profile) {
  render(<App />);
  // A fresh install goes to the welcome by itself.
  expect(
    await screen.findByRole('heading', { name: 'Ti diamo il benvenuto in TanaFit' }),
  ).toBeVisible();
  expect(screen.getByText('TanaFit non sostituisce il parere di un medico.')).toBeVisible();
  expect(window.location.hash).toBe('#/benvenuto');
  scan('welcome');
  click('Avanti');

  // Age and sex
  const user = userEvent.setup();
  expect(screen.getByRole('heading', { name: 'Quanti anni hai?' })).toBeVisible();
  await user.type(screen.getByLabelText('Età'), String(p.age));
  await user.click(screen.getByRole('radio', { name: p.sex === 'female' ? 'Donna' : 'Uomo' }));
  scan('age');
  click('Avanti');
  expect(state().profile).toMatchObject({ age: p.age, sex: p.sex });

  // Under 14: a parent is with them
  if (p.age < 14) {
    expect(screen.getByRole('heading', { name: 'Usala con un genitore' })).toBeVisible();
    click('Un genitore è con me');
    expect(state().minorAck).toBe(MONDAY);
  } else {
    expect(screen.queryByRole('heading', { name: 'Usala con un genitore' })).toBeNull();
  }

  // Equipment and days: nothing is ticked on a first launch; the user ticks what they own
  expect(screen.getByRole('heading', { name: 'Attrezzi e giorni' })).toBeVisible();
  expect(Object.values(state().equipment).some(Boolean)).toBe(false);
  scan('setup');
  configure(p);
  click('Avanti');

  // Safety: every answer is "No" (a woman is also asked about pregnancy)
  const total = p.sex === 'female' ? 7 : 6;
  for (let n = 1; n <= total; n++) {
    expect(screen.getByText(`Domanda ${n} di ${total}`)).toBeVisible();
    click('No');
  }
  expect(state().safety).toEqual({ flagged: false, date: MONDAY });

  // The test: the pull-up test only for who ticked the bar.
  expect(screen.getByText(`Prova 1 di ${p.owns.includes('bar') ? 5 : 4}`)).toBeVisible();
  await runTests(p);
  expect(await screen.findByRole('heading', { name: 'Test salvato' })).toBeVisible();
  scan('test done');
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  expect(state().fitnessTest).not.toBeNull();
  expect(state().setupDone).toBe(true);
}

async function runTests(p: Profile) {
  const { test } = p;
  const user = userEvent.setup();
  for (let guard = 0; guard < 8; guard++) {
    const heading = screen.queryByRole('heading', { level: 2 })?.textContent;
    scan(`test step "${heading}"`);
    if (screen.queryByRole('heading', { name: 'Test salvato' })) return;
    switch (heading) {
      case 'Piegamenti': {
        if (!test.push) {
          click('Salta prova');
          break;
        }
        const label = { wall: 'Al muro', knees: 'Sulle ginocchia', floor: 'A terra' }[
          test.push.variant
        ];
        await user.click(screen.getByRole('radio', { name: label }));
        clickTimes('Uno in più', test.push.reps);
        click('Avanti');
        if (screen.queryByRole('button', { name: 'Tieni questo risultato' }))
          click('Tieni questo risultato');
        break;
      }
      case 'Trazioni':
        if (test.pull === null) click('Salta prova');
        else {
          clickTimes('Uno in più', test.pull);
          click('Avanti');
        }
        break;
      case 'Alzate dalla sedia':
        if (test.chair === null) {
          click('Salta prova');
          break;
        }
        fakeTimers();
        click('Via');
        wait(33);
        expect(screen.queryByText(/s rimasti/)).toBeNull();
        clickTimes('Uno in più', test.chair);
        realTimers();
        click('Avanti');
        break;
      case 'Ponte per i glutei':
        if (test.bridge === null) click('Salta prova');
        else {
          clickTimes('Uno in più', test.bridge);
          click('Avanti');
        }
        break;
      case 'Plank':
        if (!test.plank) {
          click('Salta prova');
          break;
        }
        await user.click(
          screen.getByRole('radio', {
            name: test.plank.variant === 'knees' ? 'Sulle ginocchia' : 'Sulle punte',
          }),
        );
        fakeTimers();
        click('Via');
        if (test.plank.seconds >= 60) {
          wait(63);
        } else {
          wait(test.plank.seconds + 3);
          click('Stop');
        }
        expect(screen.getByRole('button', { name: 'Uno in meno' })).toBeVisible();
        realTimers();
        click('Avanti');
        break;
      default:
        throw new Error(`Unexpected test step: ${String(heading)}`);
    }
  }
  throw new Error('The test did not end');
}

/** What the user then sets in the settings: the equipment and the days. */
function configure(p: Profile) {
  act(() => {
    for (const id of ['db', 'bench', 'bands', 'box', 'bar'] as const) {
      if (!!state().equipment[id] !== p.owns.includes(id)) actions.toggleEquipment(id);
    }
    if (p.dumbbells) actions.setEquipmentConfig({ db: p.dumbbells });
    for (let day = 0; day < 7; day++) {
      if (state().schedule.days.includes(day) !== p.days.includes(day))
        actions.toggleTrainingDay(day);
    }
    actions.setSessionMinutes(p.minutes);
  });
}

// ---------------------------------------------------------------------------------------------
// The workout

/** Logs every set with the main button ("Fatte tutte"/"Tenuto tutto"), alternating skip and waiting out the rest. */
function playWorkout(): { sets: number; rests: number; timedSets: number } {
  let sets = 0;
  let rests = 0;
  let timedSets = 0;
  for (let guard = 0; guard < 300; guard++) {
    if (screen.queryByText("Com'è andata?")) return { sets, rests, timedSets };
    scan(`workout, step ${guard}`);
    if (screen.queryByRole('timer')) {
      rests++;
      if (rests % 2 === 0) {
        click('Salta');
      } else {
        // Wait the whole rest out: the work screen must come back by itself.
        advance(400);
        expect(screen.queryByRole('timer')).toBeNull();
      }
      continue;
    }
    const go = screen.queryByRole('button', { name: 'Parti' });
    if (go) {
      timedSets++;
      const remaining = Number(document.querySelector('output')?.textContent);
      expect(remaining).toBeGreaterThan(0);
      fireEvent.click(go);
      wait(remaining + 4);
      continue;
    }
    const done = screen.queryByRole('button', { name: /^(Fatte tutte|Tenuto tutto) \(/ });
    if (done) {
      fireEvent.click(done);
      sets++;
      continue;
    }
    throw new Error(`Workout stuck: ${visibleText()}`);
  }
  throw new Error('Workout never ended');
}

// ---------------------------------------------------------------------------------------------

describe.each(PROFILES)('walkthrough: $name', (p) => {
  it('goes from the first launch to the finished workout, the share and the next day', async () => {
    await firstLaunch(p);

    // Levels: a minor starts at level 1 at most
    const levels = Object.values(state().profile.levels);
    if (p.age < 14) expect(Math.max(...levels)).toBeLessThanOrEqual(1);

    // To the plan, then the equipment and days from the settings
    fireEvent.click(screen.getByRole('button', { name: 'Vai al mio piano' }));
    expect(await screen.findByRole('link', { name: "Inizia l'allenamento" })).toBeVisible();
    configure(p);
    scan('plan');
    const nav = screen.getByRole('navigation', { name: 'Sezioni' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Piano', 'Progressi', 'Esercizi', 'Corpo']);
    // The sample banner is gone once the profile is entered
    expect(screen.queryByText('Questo è un piano di esempio.')).toBeNull();

    // The plan fits the profile
    const { plan } = derivePlan(state());
    expect(plan.sessions.length).toBeGreaterThan(0);
    const week1 = plan.sessions.filter((s) => s.week === 0);
    expect(week1).toHaveLength(p.days.length);
    expect(plan.sessions[0]?.date).toBe(MONDAY);
    for (const session of plan.sessions) {
      for (const item of session.items) {
        const exercise = CATALOG.byId.get(item.exerciseId);
        expect(exercise, item.exerciseId).toBeDefined();
        const usable = exercise?.equipment.some((alt) =>
          alt.every((gear) => state().equipment[gear]),
        );
        expect(usable, `${item.exerciseId} needs gear the user does not own`).toBe(true);
      }
    }
    if (p.owns.length === 0) {
      // bodyweight only: nothing in the plan needs equipment
      for (const session of plan.sessions)
        for (const item of session.items)
          expect(CATALOG.byId.get(item.exerciseId)?.equipment.some((alt) => alt.length === 0)).toBe(
            true,
          );
    }

    // Open the session from the plan and start it
    const first = plan.sessions[0]!;
    const start = screen.getByRole('link', { name: "Inizia l'allenamento" });
    expect(start).toHaveAttribute('href', `#/allenamento/${first.id}`);
    const user = userEvent.setup();
    await user.click(start);
    expect(await screen.findByText(/Prima di cominciare: qualche movimento/)).toBeVisible();
    scan('warm-up');
    expect(screen.queryByRole('navigation', { name: 'Sezioni' })).toBeNull();

    fakeTimers();
    warmUp();
    expect(state().active).toMatchObject({ kind: 'strength', sessionId: first.id });
    const totalSets = first.items.reduce((sum, item) => sum + item.sets, 0);
    const played = playWorkout();
    expect(played.sets).toBe(totalSets);
    realTimers();
    await settle();

    // Finish screen
    scan('finish');
    expect(screen.getByText('Salvato nello storico')).toBeVisible();
    // Every set shown was done, and the saved session still has them all.
    expect(
      screen.getByText(new RegExp(`^\\d+ min · ${totalSets} di ${totalSets} serie$`)),
    ).toBeVisible();
    expect(state().active).toBeNull();
    expect(state().done[first.id]).toBeTruthy();
    expect(useAppStore.getState().workouts).toHaveLength(1);
    for (const answer of ['Facile', 'Giusto', 'Duro']) {
      expect(screen.getByRole('button', { name: answer })).toBeVisible();
    }
    click(p.feedback);
    expect(screen.getByRole('button', { name: p.feedback })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(state().endFeedback[first.id]).toBe(
      { Facile: 'easy', Giusto: 'ok', Duro: 'hard' }[p.feedback],
    );
    expect(screen.getByText(/^Prossima volta: /)).toBeVisible();

    // Cool-down: the stretches one after the other, then back to the end of the workout
    fakeTimers(); // each stretch has its preparation: 3, 2, 1
    click(/^Inizia il defaticamento/);
    scan('cool-down');
    expect(screen.getByRole('timer')).toBeVisible();
    for (let i = 0; i < 60; i++) {
      if (screen.queryByRole('button', { name: 'Sono pronto' })) {
        click('Sono pronto');
        advance(3);
      } else if (screen.queryByRole('button', { name: 'Avanti' })) click('Avanti');
      else break;
    }
    realTimers();
    expect(screen.getByText(/^Defaticamento fatto/)).toBeVisible();

    // Share on Signal: first the name, then the system share sheet
    await user.click(screen.getByRole('button', { name: 'Condividi' }));
    expect(screen.getByRole('heading', { name: 'Messaggio per la tana' })).toBeVisible();
    await user.type(screen.getByLabelText('Il tuo nome nei messaggi'), p.shareName);
    await user.click(screen.getByRole('button', { name: 'Continua' }));
    expect(screen.getByText(new RegExp(p.shareName))).toBeVisible();
    scan('share sheet');
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Invia' }));
    expect(share).toHaveBeenCalledTimes(1);
    const sent = (share.mock.calls[0]?.[0] as { text: string }).text;
    expect(sent).toContain(p.shareName);
    expect(sent).not.toMatch(BAD_TEXT);
    expect(screen.queryByRole('heading', { name: 'Messaggio per la tana' })).toBeNull();
    expect(state().social.displayName).toBe(p.shareName);
    expect(state().social.recent.finish).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Fine' }));
    expect(await screen.findByRole('navigation', { name: 'Sezioni' })).toBeVisible();
    scan('plan after the workout');

    // Reopen the app the next day from the same storage
    cleanup();
    await flushStore();
    vi.useFakeTimers({ toFake: ['Date'], now: at(20, 9) });
    await initStore({ persistence, today: NEXT_DAY });
    navigate({ name: 'plan' }, { replace: true });
    expect(state().schedule.start).toBe(MONDAY);
    expect(state().done[first.id]).toBeTruthy();
    render(<App />);
    const second = plan.sessions[1]!;
    const nextLink = await screen.findByRole('link', { name: "Inizia l'allenamento" });
    expect(nextLink).toHaveAttribute('href', `#/allenamento/${second.id}`);
    expect(screen.getByText(/^Prossima: /)).toBeVisible();
    const ticks = screen.getAllByRole('checkbox', { name: /come fatta/ });
    expect(ticks.filter((tick) => (tick as HTMLInputElement).checked)).toHaveLength(1);
    expect(ticks[0]).toBeChecked();
    expect(screen.queryByRole('heading', { name: 'Ti diamo il benvenuto in TanaFit' })).toBeNull();
    scan('plan the next day');

    // The whole run was quiet
    expect(missingKeys).toEqual([]);
    expect(
      consoleCalls.filter((call) => !call.includes('Encountered two children with the same key')),
    ).toEqual([]);
  }, 120_000);
});

describe('walkthrough: the checks themselves', () => {
  it('notice a missing translation key', () => {
    i18n.t('does.not.exist');
    expect(missingKeys).toContain('does.not.exist');
    missingKeys = [];
  });

  it('every key of the app exists in Italian', () => {
    // Italian is complete: nothing falls back to English.
    const en = i18n.getResourceBundle('en', 'translation') as Record<string, unknown>;
    const it = i18n.getResourceBundle('it', 'translation') as Record<string, unknown>;
    const leaves = (o: Record<string, unknown>, prefix = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === 'object' && v !== null
          ? leaves(v as Record<string, unknown>, `${prefix}${k}.`)
          : [`${prefix}${k}`],
      );
    expect(leaves(en).filter((k) => !leaves(it).includes(k))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// Bugs found by the walkthrough, fixed: kept as regression tests.

/** A finished first launch of Andrea, straight in the store (the clicks are covered above). */
function andreaInStore() {
  actions.setAgeAndSex(22, 'male');
  actions.saveSafety(false, MONDAY);
  actions.saveFitnessTest({
    date: MONDAY,
    push: { variant: 'floor', reps: 20 },
    pull: { variant: 'pullup', reps: 5 },
    chairStand: 20,
    bridge: 15,
    plank: { variant: 'floor', seconds: 60 },
  });
  configure(PROFILES[0]!);
}

describe('walkthrough: bugs', () => {
  // BUG: src/features/workout/WorkoutScreen.tsx:460 and :487. <Announce> and <SetInput> are siblings
  // and get the same key `${pos.ex}:${pos.set}:${item.exerciseId}`: React logs "Encountered two
  // children with the same key" on every set. Repro: start any workout and look at the console.
  it('the workout screen renders without console errors', async () => {
    andreaInStore();
    const first = derivePlan(state()).plan.sessions[0]!;
    navigate({ name: 'allenamento', sessionId: first.id }, { replace: true });
    render(<App />);
    await screen.findByText(/Prima di cominciare: qualche movimento/);
    fakeTimers(); // the preparation of each move counts 3, 2, 1
    warmUp();
    expect(consoleCalls).toEqual([]);
  });

  // BUG: src/engine/loads.ts:708 (balanceLoadedWeeks). A finished session is skipped by the
  // balancing, so it falls back to the sets BEFORE balancing. Andrea's first session is planned with
  // Inverted_Row 4 sets (15 in all); he does them, and once it is saved the same session has
  // Inverted_Row 3 sets (14): the finish screen says "14 di 14 serie" and the 4th row set is no
  // longer counted. Repro: Andrea profile, finish session 1 doing every set as planned.
  it('a finished session keeps the sets it had when it was done', () => {
    andreaInStore();
    const before = derivePlan(state()).plan.sessions[0]!;
    actions.startWorkout({ kind: 'strength', sessionId: before.id }, Date.now());
    for (const item of before.items)
      for (let set = 0; set < item.sets; set++)
        actions.logSet(
          before.id,
          item.exerciseId,
          set,
          item.prescription.type === 'timed' ? item.prescription.seconds : item.prescription.reps,
          [],
        );
    actions.finishWorkout({ now: Date.now(), rpe: null, minutes: 40, label: 'x' });
    const after = derivePlan(state()).plan.sessions[0]!;
    expect(after.items.map((item) => [item.exerciseId, item.sets])).toEqual(
      before.items.map((item) => [item.exerciseId, item.sets]),
    );
  });
});

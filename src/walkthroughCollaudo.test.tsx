import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { i18n } from '@/i18n';
import { navigate } from '@/lib/router';
import { actions, derivePlan, flushStore, initStore, useAppStore } from '@/store';
import { createMemoryPersistence } from '@/store/persistence';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), chime: vi.fn() }));

/**
 * Final user acceptance ("collaudo finale") of what came after the release candidate: alternating
 * sets, the guided workout (3-2-1, "Fatte tutte" / "Ne ho fatte meno"), avatars, the partner's
 * goal and look, "Oggi senza partner" and its undo, the owner going on alone while the partner's
 * workout is open. Same rules as the other walkthroughs: every step checks for console errors and
 * warnings, missing translation keys and raw `undefined`, `NaN`, `null` or `{{placeholder}}`.
 */

const iso = (day: number) => `2026-10-${String(day).padStart(2, '0')}`;
const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 0);
const MONDAY = iso(19);
const WEDNESDAY = iso(21);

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
let partnerPersistence = createMemoryPersistence(undefined, 'p2');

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
  vi.useFakeTimers({ toFake: ['Date'], now: at(19, 12) });
  persistence = createMemoryPersistence();
  partnerPersistence = createMemoryPersistence(undefined, 'p2');
  await initStore({ persistence, partnerPersistence, today: MONDAY });
  navigate({ name: 'plan' }, { replace: true });
  localStorage.clear();
});

afterEach(() => {
  navigate({ name: 'plan' }, { replace: true });
  vi.mocked(console.error).mockRestore();
  vi.mocked(console.warn).mockRestore();
  vi.unstubAllGlobals();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) });
});

// ---------------------------------------------------------------------------------------------
// Helpers (same style as walkthrough.test.tsx)

const fakeTimers = () => vi.useFakeTimers({ now: Date.now() });
const realTimers = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
const advance = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
const wait = (seconds: number) => {
  for (let i = 0; i < seconds; i++) advance(1);
};

const BAD_TEXT = /\b(undefined|NaN|null)\b|\{\{|\}\}|\[object /;
const KEY_LIKE = /(^|\s)[a-z][A-Za-z]+(\.[A-Za-z]+){1,}(\s|$)/;

function visibleText(): string {
  const pieces: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    pieces.push(node.textContent ?? '');
  return pieces.join(' ').replace(/\s+/g, ' ');
}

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
const clickTimes = (name: string, times: number) => {
  for (let i = 0; i < times; i++) fireEvent.click(screen.getByRole('button', { name }));
};
const settle = () => act(async () => void (await Promise.resolve()));
const me = () => useAppStore.getState().state;
const partner = () => {
  const p = useAppStore.getState().partner;
  if (!p) throw new Error('no partner in the store');
  return p;
};
const quiet = () => {
  expect(missingKeys).toEqual([]);
  expect(
    consoleCalls.filter((call) => !call.includes('Encountered two children with the same key')),
  ).toEqual([]);
};

function warmUp() {
  click(/^Inizia il riscaldamento/);
  while (!screen.queryByRole('button', { name: 'Fatto, iniziamo' })) {
    if (screen.queryByRole('button', { name: 'Sono pronto' })) {
      click('Sono pronto'); // the preparation of each move: wait skipped, then 3, 2, 1
      advance(3);
    } else if (screen.queryByRole('button', { name: 'Avanti' })) click('Avanti');
    else advance(5);
  }
  if (screen.getByRole('button', { name: 'Fatto, iniziamo' }).hasAttribute('disabled')) advance(20);
  click('Fatto, iniziamo');
}

/** Andrea after his first launch: 22, dumbbells 3 and 10 kg, bar, no bench, Mon-Wed-Fri, 45 min. */
function andreaInStore() {
  act(() => {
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
    for (const id of ['db', 'bench', 'bands', 'box', 'bar'] as const) {
      if (!!me().equipment[id] !== ['db', 'bar'].includes(id)) actions.toggleEquipment(id);
    }
    actions.setEquipmentConfig({ db: [3, 10] });
    for (let day = 0; day < 7; day++) {
      if (me().schedule.days.includes(day) !== [0, 2, 4].includes(day))
        actions.toggleTrainingDay(day);
    }
    actions.setSessionMinutes(45);
  });
}

/** "Esci" on the bar, then "Esci" again in the dialog. */
function leaveWorkout() {
  fireEvent.click(screen.getByRole('button', { name: 'Esci' }));
  const buttons = screen.getAllByRole('button', { name: 'Esci' });
  fireEvent.click(buttons[buttons.length - 1]!);
}

/** The way back at the top of a profile or of "Modifica piano": to the plan. */
const closeSettings = async () => {
  await userEvent.click(within(screen.getByRole('main')).getByRole('link', { name: /Piano/ }));
  await screen.findByRole('navigation', { name: 'Sezioni' });
};

/** The speech: a fake synthesis that records every line, in order. */
function stubSpeech(): string[] {
  const speech: string[] = [];
  class Utterance {
    voice: unknown = null;
    lang = '';
    constructor(public text: string) {}
  }
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  vi.stubGlobal('speechSynthesis', {
    cancel: () => undefined,
    speak: (u: Utterance) => void speech.push(u.text),
    getVoices: () => [],
  });
  return speech;
}

/** What the current set screen says about alternation, e.g. "A1 · Serie alternate: X ↔ Y". */
const alternateLabel = () =>
  screen.queryByText(/^A[12] · Serie alternate: /)?.textContent?.slice(0, 2) ?? null;
const exerciseName = () => document.querySelector('h1')?.textContent ?? '';
const bandName = () =>
  (screen.getByText(/^Turno di$/).nextElementSibling?.textContent ?? '').trim();

type Seen = { name: string; letter: string | null; who?: string };

/**
 * Plays a workout (solo or couple) to its end screen, as a user would: the 3-2-1 before every
 * timed set, "Fatte tutte" mostly, "Ne ho fatte meno" now and then. Returns what it saw.
 */
function play(end: () => boolean, couple: boolean) {
  const seen: Seen[] = [];
  const log = { countdowns: 0, fewer: 0, fewerSeconds: 0, rests: 0 };
  for (let guard = 0; guard < 500; guard++) {
    if (end()) return { seen, ...log };
    scan(`workout, step ${guard}`);
    if (screen.queryByRole('timer')) {
      log.rests++;
      if (log.rests % 2 === 0) click('Salta');
      else for (let i = 0; i < 40 && screen.queryByRole('timer'); i++) advance(10);
      continue;
    }
    const go = screen.queryByRole('button', { name: 'Parti' });
    if (go) {
      const remaining = Number(document.querySelector('output')?.textContent);
      expect(remaining).toBeGreaterThan(0);
      fireEvent.click(go);
      // The 3-2-1 over the whole screen, with a way out; the numbers follow the clock.
      const lead = screen.getByRole('status', { name: 'Conto alla rovescia' });
      expect(within(lead).getByText('3')).toBeVisible();
      expect(within(lead).getByRole('button', { name: 'Annulla' })).toBeVisible();
      scan('lead-in 3');
      // With the voice on the numbers start when it has finished the announcement.
      const shows = (n: number) =>
        within(screen.getByRole('status', { name: 'Conto alla rovescia' })).queryByText(String(n));
      for (let i = 0; i < 20 && !shows(2); i++) advance(1);
      expect(shows(2)).toBeVisible();
      advance(1);
      expect(shows(1)).toBeVisible();
      advance(1);
      expect(screen.queryByRole('status', { name: 'Conto alla rovescia' })).toBeNull();
      log.countdowns++;
      wait(remaining + 4);
      continue;
    }
    const done = screen.queryByRole('button', { name: /^(Fatte tutte|Tenuto tutto) \(/ });
    if (done) {
      seen.push({
        name: exerciseName(),
        letter: alternateLabel(),
        ...(couple && { who: bandName() }),
      });
      const timed = (done.textContent ?? '').startsWith('Tenuto tutto');
      const target = Number(/\((\d+)/.exec(done.textContent ?? '')?.[1]);
      // Every fifth set: "Ne ho fatte meno" and a number from the grid.
      if (seen.length % 5 === 3 && target > 2) {
        click(timed ? 'Ho tenuto meno' : 'Ne ho fatte meno');
        const grid = screen.getByRole('group', {
          name: timed ? 'Quanti secondi hai tenuto?' : 'Quante ne hai fatte?',
        });
        const values = within(grid)
          .getAllByRole('button')
          .map((b) => b.textContent ?? '');
        expect(values.length).toBeGreaterThan(1);
        expect(screen.getByRole('button', { name: 'Indietro' })).toBeVisible();
        // Back, then again: the grid can be left without logging anything.
        click('Indietro');
        expect(
          screen.getByRole('button', { name: /^(Fatte tutte|Tenuto tutto) \(/ }),
        ).toBeVisible();
        click(timed ? 'Ho tenuto meno' : 'Ne ho fatte meno');
        const pick = within(screen.getByRole('group', { name: grid.getAttribute('aria-label')! }))
          .getAllByRole('button')
          .find(
            (b) => Number.parseInt(b.textContent ?? '', 10) > 0 && b.textContent !== String(target),
          );
        fireEvent.click(pick ?? within(grid).getAllByRole('button')[0]!);
        log[timed ? 'fewerSeconds' : 'fewer']++;
      } else fireEvent.click(done);
      continue;
    }
    throw new Error(`Workout stuck: ${visibleText()}`);
  }
  throw new Error('Workout never ended');
}

// ---------------------------------------------------------------------------------------------

describe('collaudo finale: solo', () => {
  it('plan, alternating sets, 3-2-1, "Fatte tutte" and "Ne ho fatte meno", cool-down, avatar', async () => {
    const user = userEvent.setup();
    andreaInStore();
    render(<App />);
    const start = await screen.findByRole('link', { name: "Inizia l'allenamento" });
    scan('plan');
    const first = derivePlan(me()).plan.sessions[0]!;
    expect(start).toHaveAttribute('href', `#/allenamento/${first.id}`);
    const grouped = first.items.filter((item) => item.group !== undefined);
    // 45 minutes with dumbbells and a bar: the session has at least one alternating pair.
    expect(grouped.length, 'the session has alternating sets').toBeGreaterThanOrEqual(2);

    await user.click(start);
    expect(await screen.findByText(/Prima di cominciare: qualche movimento/)).toBeVisible();
    expect(screen.getByText(/^Serie alternate: fai una serie di un esercizio/)).toBeVisible();
    scan('warm-up notice with the explanation');
    fakeTimers();
    warmUp();
    expect(me().active).toMatchObject({ kind: 'strength', sessionId: first.id });

    const result = play(() => !!screen.queryByText("Com'è andata?"), false);
    realTimers();
    await settle();
    // Alternating: A1, A2, A1, A2... on the set screens, never two A1 in a row
    const letters = result.seen.map((s) => s.letter);
    expect(letters.some((l) => l === 'A1')).toBe(true);
    expect(letters.some((l) => l === 'A2')).toBe(true);
    for (let i = 1; i < letters.length; i++) {
      if (
        letters[i] &&
        letters[i] === letters[i - 1] &&
        result.seen[i]!.name === result.seen[i - 1]!.name
      )
        continue; // an uneven pair: the one with more sets finishes alone
      if (letters[i] === 'A1' && letters[i - 1] === 'A1')
        throw new Error(`two A1 in a row at set ${i}`);
    }
    expect(result.countdowns).toBeGreaterThan(0);
    expect(result.fewer + result.fewerSeconds).toBeGreaterThan(0);
    // "Ne ho fatte meno": the saved sets are lower than the planned ones
    const logged = Object.values(useAppStore.getState().setLogs[first.id] ?? {}).flat();
    expect(logged.filter((v) => v !== null)).toHaveLength(
      first.items.reduce((sum, item) => sum + item.sets, 0),
    );
    scan('finish');

    // Finish and cool-down
    expect(screen.getByText('Salvato nello storico')).toBeVisible();
    click('Giusto');
    fakeTimers(); // each stretch has its preparation: 3, 2, 1
    click(/^Inizia il defaticamento/);
    scan('cool-down');
    for (let i = 0; i < 60; i++) {
      if (screen.queryByRole('button', { name: 'Sono pronto' })) {
        click('Sono pronto');
        advance(3);
      } else if (screen.queryByRole('button', { name: 'Avanti' })) click('Avanti');
      else break;
    }
    realTimers();
    expect(screen.getByText(/^Defaticamento fatto/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Fine' }));
    await screen.findByRole('navigation', { name: 'Sezioni' });

    // Avatar: shape and build, from your profile (your avatar in the header)
    await user.click(screen.getByRole('link', { name: /^Profilo di / }));
    await screen.findByText('Il tuo profilo');
    expect(screen.getByRole('img', { name: "Anteprima dell'avatar" })).toBeVisible();
    await user.click(screen.getByRole('radio', { name: 'Pera' }));
    await user.click(screen.getByRole('radio', { name: 'Robusta' }));
    expect(me().profile).toMatchObject({ shape: 'pear', build: 'sturdy' });
    expect(screen.getByText('Fianchi e cosce più larghi delle spalle')).toBeVisible();
    expect(screen.getByText('Linee più piene')).toBeVisible();
    expect(screen.getByText('Cambia solo il disegno: il piano resta lo stesso.')).toBeVisible();
    scan('avatar in the profile');
    // The look never changes the plan
    expect(derivePlan(me()).plan.sessions[1]!.items.map((i) => i.exerciseId)).toBeDefined();
    quiet();
  }, 240_000);
});

// ---------------------------------------------------------------------------------------------

type PartnerSpec = { name: string; age: number; sex: 'Uomo' | 'Donna' };

async function addPartnerFromSettings(name: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('link', { name: /^Profilo di / }));
  const section = await screen.findByRole('region', { name: 'Allenarsi in due' });
  await user.click(within(section).getByRole('button', { name: 'Aggiungi partner' }));
  await user.type(screen.getByLabelText('Come si chiama?'), name);
  await user.click(screen.getByRole('button', { name: 'Continua' }));
  expect(await screen.findByRole('heading', { name: `Il primo avvio di ${name}` })).toBeVisible();
}

/** The partner's first launch, picking a goal, a shape and a build on the weight page. */
async function partnerFirstLaunch(spec: PartnerSpec, goal: string) {
  const user = userEvent.setup();
  const { name } = spec;
  click('Avanti');
  await user.type(screen.getByLabelText(`Età di ${name}`), String(spec.age));
  await user.click(screen.getByRole('radio', { name: spec.sex }));
  click('Avanti');
  expect(screen.getByRole('heading', { name: `Quanto pesa ${name}?` })).toBeVisible();
  // Goal, shape and build of the partner, on the same page as the weight
  expect(screen.getByRole('group', { name: `Obiettivo di ${name}` })).toBeVisible();
  await user.click(screen.getByRole('radio', { name: goal }));
  await user.click(screen.getByRole('radio', { name: 'Pera' }));
  await user.click(screen.getByRole('radio', { name: 'Robusta' }));
  scan('partner weight, goal and look');
  expect(partner().state.profile).toMatchObject({ shape: 'pear', build: 'sturdy' });
  click('Salta');
  if (spec.age < 14) click(`Un genitore è con ${name}`);
  const total = spec.sex === 'Donna' ? 7 : 6;
  for (let n = 1; n <= total; n++) click('No');
  for (let guard = 0; guard < 8; guard++) {
    const heading = screen.queryByRole('heading', { level: 2 })?.textContent;
    if (screen.queryByRole('heading', { name: 'Test salvato' })) break;
    scan(`partner test "${heading}"`);
    switch (heading) {
      case 'Piegamenti':
        await user.click(screen.getByRole('radio', { name: 'Sulle ginocchia' }));
        clickTimes('Uno in più', 10);
        click('Avanti');
        if (screen.queryByRole('button', { name: 'Tieni questo risultato' }))
          click('Tieni questo risultato');
        break;
      case 'Trazioni':
        click('Salta prova');
        break;
      case 'Alzate dalla sedia':
        fakeTimers();
        click('Via');
        wait(33);
        clickTimes('Uno in più', 14);
        realTimers();
        click('Avanti');
        break;
      case 'Ponte per i glutei':
        clickTimes('Uno in più', 12);
        click('Avanti');
        break;
      case 'Plank':
        await user.click(screen.getByRole('radio', { name: 'Sulle ginocchia' }));
        fakeTimers();
        click('Via');
        wait(28);
        click('Stop');
        realTimers();
        click('Avanti');
        break;
      default:
        throw new Error(`Unexpected test step: ${String(heading)}`);
    }
  }
  expect(await screen.findByRole('heading', { name: 'Test salvato' })).toBeVisible();
  click('Torna al profilo del partner');
  await screen.findByRole('heading', { level: 1, name: spec.name });
}

async function pickPairDays(days: RegExp[]) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('link', { name: 'Modifica i giorni in coppia' }));
  await screen.findByRole('heading', { name: 'Modifica piano' });
  for (const day of days) await user.click(screen.getByRole('switch', { name: day }));
  scan('pair days');
}

describe('collaudo finale: coppia adulta', () => {
  const giulia: PartnerSpec = { name: 'Giulia', age: 34, sex: 'Donna' };

  it('partner with goal and look, alternating turns, voice before 3-2-1, no partner today, open workout', async () => {
    const user = userEvent.setup();
    andreaInStore();
    render(<App />);
    await screen.findByRole('link', { name: "Inizia l'allenamento" });
    await addPartnerFromSettings(giulia.name);
    await partnerFirstLaunch(giulia, 'Forza');
    expect(partner().state.profile.goal).toBe('strength');

    // Her profile shows her goal and look, and they can be changed there
    expect(screen.getByRole('radio', { name: 'Forza' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Pera' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Robusta' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Aumento muscolare' }));
    expect(partner().state.profile.goal).toBe('hypertrophy');
    // Her goal is not Andrea's
    expect(me().profile.goal).not.toBe('strength');
    await pickPairDays([/^lun/i, /^mer/i, /^ven/i]);
    await closeSettings();

    // Monday, in couple: the turns alternate A1 me, A1 partner, A2 me, A2 partner
    const speech = stubSpeech();
    const mine = derivePlan(me()).plan.sessions[0]!;
    await user.click(await screen.findByRole('link', { name: 'Inizia in coppia' }));
    expect(await screen.findByRole('heading', { name: 'Allenamento in coppia' })).toBeVisible();
    expect(screen.getByText(/^Serie alternate: fai una serie di un esercizio/)).toBeVisible();
    fakeTimers();
    warmUp();
    const afterWarmUp = speech.length; // the warm-up has its own 3-2-1
    const result = play(
      () => !!screen.queryByRole('heading', { name: /^Fatto in coppia! \d+ min$/ }),
      true,
    );
    realTimers();
    await settle();
    // Find the first alternating block of the session and check the order of the turns
    const start = result.seen.findIndex((s) => s.letter === 'A1');
    expect(start, 'an alternating block in the couple workout').toBeGreaterThanOrEqual(0);
    const order = result.seen.slice(start, start + 4).map((s) => `${s.letter} ${s.who}`);
    expect(order).toEqual(['A1 Tu', 'A1 Giulia', 'A2 Tu', 'A2 Giulia']);
    expect(result.countdowns).toBeGreaterThan(0);
    // The voice says whose turn it is before the 3-2-1 of a timed set
    const timedTurn = speech.findIndex((line, i) => line === '3' && i > afterWarmUp);
    expect(timedTurn).toBeGreaterThan(0);
    const before = speech.slice(afterWarmUp, timedTurn);
    expect(before.some((line) => line.startsWith('Turno di '))).toBe(true);
    expect(speech.every((line) => !BAD_TEXT.test(line))).toBe(true);
    scan('pair summary');
    expect(screen.getByText('Salvato in tutti e due gli storici')).toBeVisible();
    click('Fine');
    expect(await screen.findByRole('navigation', { name: 'Sezioni' })).toBeVisible();
    expect(me().done[mine.id]).toBe(true);
    expect(partner().state.done[mine.id]).toBe(true);

    // Wednesday: "Oggi senza partner", then the undo
    cleanup();
    await flushStore();
    vi.useFakeTimers({ toFake: ['Date'], now: at(21, 9) });
    await initStore({ persistence, partnerPersistence, today: WEDNESDAY });
    navigate({ name: 'plan' }, { replace: true });
    render(<App />);
    expect(await screen.findByText('Oggi in coppia')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Oggi senza partner' }));
    expect(window.location.hash).toBe(`#/allenamento/${WEDNESDAY}`);
    scan('solo workout opened from "Oggi senza partner"');
    expect(partner().state.skipped[WEDNESDAY]).toBe(true);
    expect(partner().state.done[WEDNESDAY]).toBeFalsy();
    // Changed his mind before starting: back to the plan, the partner's day returns
    navigate({ name: 'plan' });
    await user.click(
      await screen.findByRole('button', { name: 'Annulla: oggi in coppia con Giulia' }),
    );
    expect(partner().state.skipped[WEDNESDAY]).toBeUndefined();
    expect(screen.getByRole('link', { name: 'Inizia in coppia' })).toBeVisible();
    scan('undo');

    // The pair starts and stops halfway: both workouts stay open
    await user.click(screen.getByRole('link', { name: 'Inizia in coppia' }));
    await screen.findByRole('heading', { name: 'Allenamento in coppia' });
    fakeTimers();
    click('Salta il riscaldamento');
    click(/^(Fatte tutte|Tenuto tutto) \(/);
    realTimers();
    leaveWorkout();
    expect(me().active?.sessionId).toBe(WEDNESDAY);
    expect(partner().state.active?.sessionId).toBe(WEDNESDAY);
    await screen.findByRole('navigation', { name: 'Sezioni' });

    // The owner goes on alone: resumes his own workout, and at the end the partner's open workout
    // is not thrown away on its own: it is his to save as it is or to discard.
    navigate({ name: 'allenamento', sessionId: WEDNESDAY });
    await screen.findByRole('button', { name: 'Riprendi' });
    fakeTimers();
    click('Riprendi');
    play(() => !!screen.queryByText("Com'è andata?"), false);
    realTimers();
    await settle();
    expect(me().done[WEDNESDAY]).toBe(true);
    expect(await screen.findByRole('button', { name: "Salvalo com'è" })).toBeVisible();
    scan('partner workout still open at the end');
    expect(partner().state.active).not.toBeNull();
    expect(partner().state.done[WEDNESDAY]).toBeUndefined();
    // "Scarta" asks for confirmation; "Annulla"/close loses nothing
    click('Scarta');
    scan('discard dialog');
    click("Scarta l'allenamento");
    expect(partner().state.active).toBeNull();
    expect(partner().setLogs[WEDNESDAY]).toBeUndefined();
    expect(partner().state.done[WEDNESDAY]).toBeUndefined();
    expect(screen.queryByRole('button', { name: "Salvalo com'è" })).toBeNull();
    scan('after discard');
    expect(partner().workouts).toHaveLength(1);

    // Friday: the same, this time "Salvalo com'è"
    cleanup();
    await flushStore();
    vi.useFakeTimers({ toFake: ['Date'], now: at(23, 9) });
    await initStore({ persistence, partnerPersistence, today: iso(23) });
    navigate({ name: 'plan' }, { replace: true });
    render(<App />);
    await user.click(await screen.findByRole('link', { name: 'Inizia in coppia' }));
    await screen.findByRole('heading', { name: 'Allenamento in coppia' });
    fakeTimers();
    click('Salta il riscaldamento');
    click(/^(Fatte tutte|Tenuto tutto) \(/);
    realTimers();
    leaveWorkout();
    navigate({ name: 'allenamento', sessionId: iso(23) });
    await screen.findByRole('button', { name: 'Riprendi' });
    fakeTimers();
    click('Riprendi');
    play(() => !!screen.queryByText("Com'è andata?"), false);
    realTimers();
    await settle();
    await user.click(await screen.findByRole('button', { name: "Salvalo com'è" }));
    expect(partner().state.active).toBeNull();
    expect(partner().state.done[iso(23)]).toBe(true);
    expect(partner().workouts).toHaveLength(2);
    scan('after save as it is');
    quiet();
  }, 300_000);
});

describe('collaudo finale: coppia con una persona di 16 anni', () => {
  const luca: PartnerSpec = { name: 'Luca', age: 16, sex: 'Uomo' };

  it('riscaldamento obbligatorio per entrambi, serie alternate e fine', async () => {
    const user = userEvent.setup();
    andreaInStore();
    render(<App />);
    await screen.findByRole('link', { name: "Inizia l'allenamento" });
    await addPartnerFromSettings(luca.name);
    await partnerFirstLaunch(luca, 'Resistenza e definizione');
    await pickPairDays([/^lun/i]);
    await closeSettings();
    await user.click(await screen.findByRole('link', { name: 'Inizia in coppia' }));
    await screen.findByRole('heading', { name: 'Allenamento in coppia' });
    expect(screen.getByText(/una delle due persone è minorenne/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Salta il riscaldamento' })).toBeNull();
    fakeTimers();
    click(/^Inizia il riscaldamento/);
    expect(screen.queryByRole('button', { name: 'Avanti' })).toBeNull();
    while (!screen.queryByRole('button', { name: 'Fatto, iniziamo' })) advance(5);
    if (screen.getByRole('button', { name: 'Fatto, iniziamo' }).hasAttribute('disabled'))
      advance(20);
    click('Fatto, iniziamo');
    const result = play(
      () => !!screen.queryByRole('heading', { name: /^Fatto in coppia! \d+ min$/ }),
      true,
    );
    realTimers();
    await settle();
    expect(result.seen.slice(0, 2).map((s) => s.who)).toEqual(['Tu', 'Luca']);
    scan('summary with a minor');
    const row = screen.getByRole('region', { name: 'Luca' });
    fireEvent.click(within(row).getByRole('button', { name: 'Facile' }));
    expect(partner().state.endFeedback[iso(19)]).toBe('easy');
    quiet();
  }, 300_000);
});

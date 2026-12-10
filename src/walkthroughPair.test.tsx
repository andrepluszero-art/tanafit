import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { i18n } from '@/i18n';
import { navigate } from '@/lib/router';
import { actions, CATALOG, derivePlan, flushStore, initStore, useAppStore } from '@/store';
import { createMemoryPersistence } from '@/store/persistence';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), chime: vi.fn() }));

/**
 * Acceptance walkthrough of couple mode ("collaudo della coppia"): the owner of the phone and a
 * partner, driven only through the screens. The owner is Andrea (already set up: the first launch
 * is covered by `walkthrough.test.tsx`); everything about the partner is clicked: Settings →
 * "Allenarsi in due" → "Aggiungi partner" → the partner's first launch → the pair days → Today →
 * the turns → the summary → the single message → each person's progress → "Oggi senza partner" →
 * removing the partner → bringing them back.
 *
 * As in the first walkthrough, every step also checks that nothing looks broken: no console error
 * or warning, no missing translation key, no raw `undefined`, `NaN`, `null` or `{{placeholder}}`.
 */

const iso = (day: number) => `2026-10-${String(day).padStart(2, '0')}`;
const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 0);
// Andrea trains on Monday, Wednesday and Friday; the plan starts on Monday the 19th.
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
  Reflect.deleteProperty(navigator, 'share');
  vi.unstubAllGlobals();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) });
});

// ---------------------------------------------------------------------------------------------
// Helpers

const fakeTimers = () => vi.useFakeTimers({ now: Date.now() });
const realTimers = () => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
const advance = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
/** One second at a time, like a real clock. */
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

/** Everything that talks about the couple, for the checks of "invisible". */
const COUPLE_TEXTS = [/in coppia/i, /oggi senza partner/i, /partner/i, /allenarsi in due/i];
const expectNoCouple = (where: string) => {
  const text = visibleText();
  for (const pattern of COUPLE_TEXTS) expect(text, `${where}: ${pattern}`).not.toMatch(pattern);
  expect(screen.queryByRole('group', { name: 'Di chi sono i dati' }), where).toBeNull();
};

/** The warm-up, whole: the moves, then the light set. A minor has no "Avanti": the moves run out. */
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

type PartnerSpec = {
  name: string;
  age: number;
  sex: 'Uomo' | 'Donna';
  pushReps: number;
  bridge: number;
};

/** Your avatar → your profile → "Allenarsi in due" → "Aggiungi partner" → the name. Ends on the partner's first launch. */
async function addPartnerFromSettings(name: string) {
  const user = userEvent.setup();
  await openMyProfile();
  const section = await screen.findByRole('region', { name: 'Allenarsi in due' });
  scan('settings');
  expect(within(section).getByText(/Un'altra persona si allena con te/)).toBeVisible();
  expect(within(section).queryByRole('button', { name: 'Rimuovi partner' })).toBeNull();
  await user.click(within(section).getByRole('button', { name: 'Aggiungi partner' }));
  await user.type(screen.getByLabelText('Come si chiama?'), name);
  await user.click(screen.getByRole('button', { name: 'Continua' }));
  expect(window.location.hash).toBe('#/benvenuto?persona=p2');
  expect(await screen.findByRole('heading', { name: `Il primo avvio di ${name}` })).toBeVisible();
}

/** The partner's first launch: the same questions as Andrea's, about them. Ends on the partner's profile. */
async function partnerFirstLaunch(spec: PartnerSpec) {
  const user = userEvent.setup();
  const { name } = spec;
  expect(screen.getByText(name[0]!, { selector: 'span' })).toBeVisible();
  click('Avanti');
  expect(screen.getByRole('heading', { name: `Quanti anni ha ${name}?` })).toBeVisible();
  await user.type(screen.getByLabelText(`Età di ${name}`), String(spec.age));
  await user.click(screen.getByRole('radio', { name: spec.sex }));
  scan('partner age');
  click('Avanti');
  expect(screen.getByRole('heading', { name: `Quanto pesa ${name}?` })).toBeVisible();
  scan('partner weight');
  click('Salta');
  if (spec.age < 14) {
    expect(screen.getByRole('heading', { name: `Con ${name} serve un genitore` })).toBeVisible();
    click(`Un genitore è con ${name}`);
  }
  // The equipment and the days are Andrea's: nothing to set up here.
  expect(screen.queryByRole('heading', { name: 'Attrezzi e giorni' })).toBeNull();
  const total = spec.sex === 'Donna' ? 7 : 6;
  for (let n = 1; n <= total; n++) {
    expect(screen.getByText(`Domanda ${n} di ${total}`)).toBeVisible();
    click('No');
  }
  // Andrea owns the bar, so there are five tests.
  expect(screen.getByText('Prova 1 di 5')).toBeVisible();
  await partnerTests(spec);
  expect(await screen.findByRole('heading', { name: 'Test salvato' })).toBeVisible();
  scan('partner test done');
  expect(screen.getByRole('heading', { name: `I livelli di partenza di ${name}` })).toBeVisible();
  expect(partner().state.fitnessTest).not.toBeNull();
  expect(partner().state.profile).toMatchObject({ age: spec.age });
  // Nothing of Andrea changed.
  expect(me().profile.age).toBe(22);
  click('Torna al profilo del partner');
  expect(await screen.findByRole('heading', { level: 1, name: spec.name })).toBeVisible();
}

async function partnerTests(spec: PartnerSpec) {
  const user = userEvent.setup();
  for (let guard = 0; guard < 8; guard++) {
    const heading = screen.queryByRole('heading', { level: 2 })?.textContent;
    scan(`partner test step "${heading}"`);
    if (screen.queryByRole('heading', { name: 'Test salvato' })) return;
    switch (heading) {
      case 'Piegamenti':
        await user.click(screen.getByRole('radio', { name: 'Sulle ginocchia' }));
        clickTimes('Uno in più', spec.pushReps);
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
        clickTimes('Uno in più', spec.bridge);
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
  throw new Error('The partner test did not end');
}

/** From the partner's profile to "Modifica piano": switch "in coppia" on the given weekdays among Andrea's days. */
async function pickPairDays(days: RegExp[]) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('link', { name: 'Modifica i giorni in coppia' }));
  expect(await screen.findByRole('heading', { name: 'Modifica piano' })).toBeVisible();
  expect(screen.getByText(/Negli altri giorni ti alleni senza partner/)).toBeVisible();
  // Only Andrea's three days are offered.
  expect(screen.getAllByRole('switch')).toHaveLength(3);
  expect(screen.queryByRole('switch', { name: /^(mar|gio|sab|dom)/i })).toBeNull();
  for (const day of days) await user.click(screen.getByRole('switch', { name: day }));
  expect(screen.getByText(new RegExp(`^Giorni in coppia · ${days.length} giorn`))).toBeVisible();
  scan('pair days');
}

/**
 * The way back at the top of a profile or of "Modifica piano": to the plan (from the partner's
 * profile it goes through yours first).
 */
const closeSettings = async () => {
  const back = () => within(screen.getByRole('main')).queryByRole('link', { name: /Piano/ });
  if (!back()) {
    await userEvent.click(
      within(screen.getByRole('main')).getByRole('link', { name: /Il tuo profilo/ }),
    );
  }
  await userEvent.click(back()!);
  await screen.findByRole('navigation', { name: 'Sezioni' });
};

/** Your avatar in the header opens your profile (with a partner there are two: yours is the first). */
const openMyProfile = () =>
  userEvent.click(screen.getAllByRole('link', { name: /^Profilo di / })[0]!);

const bandName = () =>
  (screen.getByText(/^Turno di$/).nextElementSibling?.textContent ?? '').trim();

/**
 * Plays the turns to the summary. Records who did every set. Rests: one skipped, one waited out,
 * alternating, in small steps.
 */
function playPair(): string[] {
  const turns: string[] = [];
  let rests = 0;
  for (let guard = 0; guard < 400; guard++) {
    if (screen.queryByRole('heading', { name: /^Fatto in coppia! \d+ min$/ })) return turns;
    scan(`pair workout, step ${guard}`);
    if (screen.queryByRole('timer')) {
      rests++;
      if (rests % 2 === 0) click('Salta');
      else for (let i = 0; i < 40 && screen.queryByRole('timer'); i++) advance(10);
      continue;
    }
    const go = screen.queryByRole('button', { name: 'Parti' });
    if (go) {
      const remaining = Number(document.querySelector('output')?.textContent);
      expect(remaining).toBeGreaterThan(0);
      fireEvent.click(go);
      // the 3-2-1 starts when the voice has finished the announcement
      wait(remaining + 45);
      continue;
    }
    const done = screen.queryByRole('button', { name: /^(Fatte tutte|Tenuto tutto) \(/ });
    if (done) {
      turns.push(bandName());
      fireEvent.click(done);
      continue;
    }
    throw new Error(`Pair workout stuck: ${visibleText()}`);
  }
  throw new Error('Pair workout never ended');
}

/** Plays a solo workout (Andrea alone) to the end screen. */
function playSolo() {
  let sets = 0;
  for (let guard = 0; guard < 300; guard++) {
    if (screen.queryByText("Com'è andata?")) return sets;
    scan(`solo workout, step ${guard}`);
    if (screen.queryByRole('timer')) {
      click('Salta');
      continue;
    }
    const go = screen.queryByRole('button', { name: 'Parti' });
    if (go) {
      const remaining = Number(document.querySelector('output')?.textContent);
      fireEvent.click(go);
      // the 3-2-1 starts when the voice has finished the announcement
      wait(remaining + 45);
      continue;
    }
    const done = screen.queryByRole('button', { name: /^(Fatte tutte|Tenuto tutto) \(/ });
    if (done) {
      fireEvent.click(done);
      sets++;
      continue;
    }
    throw new Error(`Solo workout stuck: ${visibleText()}`);
  }
  throw new Error('Solo workout never ended');
}

const setsOf = (state: { items: readonly { sets: number }[] }) =>
  state.items.reduce((sum, item) => sum + item.sets, 0);

/** The sets each person did in a session, from the saved logs. */
const doneSets = (logs: Record<string, Record<string, readonly (number | null)[]>>, id: string) =>
  Object.values(logs[id] ?? {})
    .flat()
    .filter((value) => value !== null).length;

async function reopenOn(day: number) {
  cleanup();
  await flushStore();
  vi.useFakeTimers({ toFake: ['Date'], now: at(day, 9) });
  await initStore({ persistence, partnerPersistence, today: iso(day) });
  navigate({ name: 'plan' }, { replace: true });
  render(<App />);
}

const goTo = async (name: 'Piano' | 'Progressi') => {
  const nav = await screen.findByRole('navigation', { name: 'Sezioni' });
  await userEvent.click(within(nav).getByRole('link', { name }));
};

// ---------------------------------------------------------------------------------------------

describe('walkthrough: nobody touches "Aggiungi partner"', () => {
  it('the couple is invisible in the first launch, the plan, today and the progress', async () => {
    // A real first launch, up to the plan.
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Ti diamo il benvenuto in TanaFit' }),
    ).toBeVisible();
    expectNoCouple('welcome');
    click('Avanti');
    expectNoCouple('age');
    cleanup();
    andreaInStore();
    navigate({ name: 'plan' }, { replace: true });
    render(<App />);
    expect(await screen.findByRole('link', { name: "Inizia l'allenamento" })).toBeVisible();
    expectNoCouple('plan');
    expect(screen.queryByRole('link', { name: 'Inizia in coppia' })).toBeNull();
    await goTo('Progressi');
    await screen.findByRole('heading', { name: 'Progressi' });
    expectNoCouple('progress');
    await goTo('Piano');
    expectNoCouple('plan again');
    expect(me().partner ?? null).toBeNull();
    expect(useAppStore.getState().partner).toBeNull();
    // The only door is your profile.
    await openMyProfile();
    expect(await screen.findByRole('region', { name: 'Allenarsi in due' })).toBeVisible();
    expect(screen.queryByText('Giorni in coppia')).toBeNull();
    expect(consoleCalls).toEqual([]);
  });
});

describe('walkthrough: couple, adult and adult', () => {
  const giulia: PartnerSpec = { name: 'Giulia', age: 34, sex: 'Donna', pushReps: 8, bridge: 12 };

  it('from "Aggiungi partner" to the shared message, the solo day and the removal', async () => {
    const user = userEvent.setup();
    andreaInStore();
    render(<App />);
    expect(await screen.findByRole('link', { name: "Inizia l'allenamento" })).toBeVisible();

    // Settings → Allenarsi in due → Aggiungi partner → the partner's first launch
    await addPartnerFromSettings(giulia.name);
    await partnerFirstLaunch(giulia);
    expect(me().partner).toMatchObject({ name: 'Giulia', active: true, pairDays: [] });

    // Without pair days, today is a normal solo card
    await closeSettings();
    expect(screen.queryByRole('link', { name: 'Inizia in coppia' })).toBeNull();
    expect(screen.getByRole('link', { name: "Inizia l'allenamento" })).toBeVisible();

    // The pair days, chosen among Andrea's: Monday and Wednesday
    await user.click(screen.getByRole('link', { name: 'Profilo di Giulia' }));
    await screen.findByRole('heading', { level: 1, name: 'Giulia' });
    expect(
      screen.getByText(/Giulia progredisce solo con le sessioni fatte in coppia/),
    ).toBeVisible();
    await pickPairDays([/^lun/i, /^mer/i]);
    expect(me().partner?.pairDays).toEqual([0, 2]);
    await closeSettings();

    // Today (Monday) is a pair day
    expect(await screen.findByText('Oggi in coppia')).toBeVisible();
    scan('today in couple');
    const mine = derivePlan(me()).plan.sessions[0]!;
    const theirs = derivePlan(partner().state).plan.sessions.find((s) => s.id === mine.id)!;
    expect(theirs).toBeDefined();
    // Same session, her own variants (a different set of exercises, or at least other doses)
    const start = screen.getByRole('link', { name: 'Inizia in coppia' });
    expect(start).toHaveAttribute('href', `#/coppia/${mine.id}`);
    expect(screen.getByRole('link', { name: 'Oggi senza partner' })).toHaveAttribute(
      'href',
      `#/allenamento/${mine.id}`,
    );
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
    await user.click(start);

    // Warm-up, then the turns
    expect(await screen.findByRole('heading', { name: 'Allenamento in coppia' })).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Sezioni' })).toBeNull();
    scan('pair warm-up');
    // An adult pair: the warm-up can be skipped
    expect(screen.getByRole('button', { name: 'Salta il riscaldamento' })).toBeVisible();
    fakeTimers();
    warmUp();
    expect(me().active).toMatchObject({ kind: 'strength', sessionId: mine.id });
    expect(partner().state.active).toMatchObject({ kind: 'strength', sessionId: mine.id });
    expect(bandName()).toBe('Tu');
    expect(screen.getByText(/^Dopo: Giulia, /)).toBeVisible();

    const turns = playPair();
    realTimers();
    await settle();
    // Alternating, set by set: the first exercise goes Andrea, Giulia, Andrea, Giulia
    expect(turns.slice(0, 4)).toEqual(['Tu', 'Giulia', 'Tu', 'Giulia']);
    expect(turns.filter((n) => n === 'Tu')).toHaveLength(
      doneSets(useAppStore.getState().setLogs, mine.id),
    );
    expect(turns.filter((n) => n === 'Giulia')).toHaveLength(doneSets(partner().setLogs, mine.id));
    expect(speech.some((line) => /^Turno di Giulia, serie \d di \d\./.test(line))).toBe(true);
    vi.unstubAllGlobals();

    // Summary: two rows, each with their sets and their own answer
    scan('pair summary');
    expect(screen.getByText('Salvato in tutti e due gli storici')).toBeVisible();
    const rowMe = screen.getByRole('region', { name: 'Tu' });
    const rowGiulia = screen.getByRole('region', { name: 'Giulia' });
    expect(
      within(rowMe).getByText(new RegExp(`^${setsOf(mine)} di ${setsOf(mine)} serie$`)),
    ).toBeVisible();
    const giuliaSets = setsOf(theirs);
    expect(within(rowGiulia).getByText(`${giuliaSets} di ${giuliaSets} serie`)).toBeVisible();
    for (const row of [rowMe, rowGiulia]) {
      for (const answer of ['Facile', 'Giusto', 'Duro'])
        expect(within(row).getByRole('button', { name: answer })).toBeVisible();
    }
    fireEvent.click(within(rowMe).getByRole('button', { name: 'Giusto' }));
    fireEvent.click(within(rowGiulia).getByRole('button', { name: 'Duro' }));
    expect(me().endFeedback[mine.id]).toBe('ok');
    expect(partner().state.endFeedback[mine.id]).toBe('hard');
    expect(me().done[mine.id]).toBe(true);
    expect(partner().state.done[mine.id]).toBe(true);
    expect(me().active).toBeNull();
    expect(partner().state.active).toBeNull();
    expect(useAppStore.getState().workouts).toHaveLength(1);
    expect(partner().workouts).toHaveLength(1);
    expect(partner().workouts[0]!.minutes).toBe(useAppStore.getState().workouts[0]!.minutes);

    // One message for the couple, with both names
    await user.click(screen.getByRole('button', { name: 'Condividi' }));
    await user.type(screen.getByLabelText('Il tuo nome nei messaggi'), 'Andrea');
    await user.click(screen.getByRole('button', { name: 'Continua' }));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText(/Andrea/)).toBeVisible();
    expect(within(sheet).getByText(/Giulia/)).toBeVisible();
    scan('couple message');
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await user.click(screen.getByRole('button', { name: 'Invia' }));
    expect(share).toHaveBeenCalledTimes(1);
    const sent = (share.mock.calls[0]?.[0] as { text: string }).text;
    expect(sent).toContain('Andrea');
    expect(sent).toContain('Giulia');
    expect(sent).not.toMatch(BAD_TEXT);
    expect(me().social.recent.pair).toHaveLength(1);
    // One message only: nothing was prepared for the finish of a solo workout.
    expect(me().social.recent.finish ?? []).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Fine' }));
    expect(await screen.findByRole('navigation', { name: 'Sezioni' })).toBeVisible();

    // Each person's progress through the selector
    await goTo('Progressi');
    const selector = await screen.findByRole('group', { name: 'Di chi sono i dati' });
    expect(within(selector).getByText('Andrea', { selector: 'span' })).toBeVisible();
    expect(within(selector).getByText('Giulia', { selector: 'span' })).toBeVisible();
    scan('progress of Andrea');
    await user.click(within(selector).getByRole('radio', { name: /Giulia/ }));
    expect(await screen.findByRole('heading', { name: 'Progressi' })).toBeVisible();
    expect(useAppStore.getState().viewed).toBe('p2');
    scan('progress of Giulia');
    await goTo('Piano');
    expect(await screen.findByRole('heading', { name: 'Piano in coppia di Giulia' })).toBeVisible();
    expect(screen.getByText('Fatta')).toBeVisible();
    scan('plan of Giulia');
    await user.click(
      within(screen.getByRole('group', { name: 'Di chi sono i dati' })).getByRole('radio', {
        name: /Andrea/,
      }),
    );
    expect(
      await screen.findByRole('link', { name: /^Inizia in coppia$|^Inizia l'allenamento$/ }),
    ).toBeVisible();

    // Wednesday is a pair day too: this time Andrea trains alone ("Oggi senza partner")
    await reopenOn(21);
    expect(await screen.findByText('Oggi in coppia')).toBeVisible();
    expect(partner().state.done[mine.id]).toBe(true);
    const wednesday = derivePlan(me()).plan.sessions.find((s) => s.id === WEDNESDAY)!;
    expect(screen.getByRole('link', { name: 'Inizia in coppia' })).toHaveAttribute(
      'href',
      `#/coppia/${WEDNESDAY}`,
    );
    await user.click(screen.getByRole('link', { name: 'Oggi senza partner' }));
    expect(await screen.findByText(/Prima di cominciare: qualche movimento/)).toBeVisible();
    expect(screen.queryByText(/Turno di/)).toBeNull();
    fakeTimers();
    click('Salta il riscaldamento');
    expect(me().active).toMatchObject({ sessionId: WEDNESDAY });
    expect(partner().state.active).toBeNull();
    const played = playSolo();
    expect(played).toBe(setsOf(wednesday));
    realTimers();
    await settle();
    expect(me().done[WEDNESDAY]).toBe(true);
    // Giulia did not move: she progresses only with the sessions done together
    expect(partner().state.done[WEDNESDAY]).toBeFalsy();
    expect(partner().workouts).toHaveLength(1);
    expect(doneSets(partner().setLogs, WEDNESDAY)).toBe(0);
    scan('solo finish');
    await user.click(screen.getByRole('button', { name: 'Fine' }));
    await screen.findByRole('navigation', { name: 'Sezioni' });

    // Remove Giulia, keeping her data: everything about the couple disappears
    await user.click(screen.getByRole('link', { name: 'Profilo di Giulia' }));
    await screen.findByRole('heading', { level: 1, name: 'Giulia' });
    await user.click(screen.getByRole('button', { name: 'Rimuovi partner' }));
    await user.click(screen.getByRole('button', { name: 'Rimuovi e tieni i dati' }));
    expect(me().partner).toMatchObject({ active: false });
    // Her profile is gone with her avatar: back to yours, with the way to bring her back
    expect(await screen.findByText(/I suoi dati sono ancora su questo telefono/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Profilo di Giulia' })).toBeNull();
    await closeSettings();
    expectNoCouple('plan after the removal');
    await goTo('Progressi');
    await screen.findByRole('heading', { name: 'Progressi' });
    expectNoCouple('progress after the removal');
    expect(useAppStore.getState().viewed).toBe('me');

    // Bring her back: her history is still there
    await openMyProfile();
    await screen.findByRole('region', { name: 'Allenarsi in due' });
    await user.click(screen.getByRole('button', { name: 'Riattiva Giulia' }));
    expect(me().partner).toMatchObject({ active: true, pairDays: [0, 2] });
    expect(partner().workouts).toHaveLength(1);
    await closeSettings();
    await goTo('Progressi');
    expect(await screen.findByRole('group', { name: 'Di chi sono i dati' })).toBeVisible();

    expect(missingKeys).toEqual([]);
    expect(
      consoleCalls.filter((call) => !call.includes('Encountered two children with the same key')),
    ).toEqual([]);
  }, 240_000);
});

describe('walkthrough: couple, adult and 16-year-old', () => {
  const luca: PartnerSpec = { name: 'Luca', age: 16, sex: 'Uomo', pushReps: 10, bridge: 12 };

  it('the warm-up is locked for both, the under-18 rules apply, and the workout ends', async () => {
    const user = userEvent.setup();
    andreaInStore();
    render(<App />);
    await screen.findByRole('link', { name: "Inizia l'allenamento" });
    await addPartnerFromSettings(luca.name);
    await partnerFirstLaunch(luca);
    await pickPairDays([/^lun/i]);
    await closeSettings();

    const mine = derivePlan(me()).plan.sessions[0]!;
    const theirs = derivePlan(partner().state).plan.sessions.find((s) => s.id === mine.id)!;
    // Under-18 rules: a weighted exercise starts at 8 repetitions or more
    for (const item of theirs.items) {
      const exercise = CATALOG.byId.get(item.exerciseId);
      if (exercise?.type === 'weighted' && item.prescription.type === 'reps')
        expect(item.prescription.reps, item.exerciseId).toBeGreaterThanOrEqual(8);
    }

    expect(await screen.findByText('Oggi in coppia')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Inizia in coppia' }));
    expect(await screen.findByRole('heading', { name: 'Allenamento in coppia' })).toBeVisible();
    expect(screen.getByText(/una delle due persone è minorenne/)).toBeVisible();
    // No way to skip, for neither of them
    expect(screen.queryByRole('button', { name: 'Salta il riscaldamento' })).toBeNull();
    fakeTimers();
    click(/^Inizia il riscaldamento/);
    expect(screen.queryByRole('button', { name: 'Salta il riscaldamento' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Avanti' })).toBeNull();
    scan('locked warm-up');
    while (!screen.queryByRole('button', { name: 'Fatto, iniziamo' })) advance(5);
    if (screen.getByRole('button', { name: 'Fatto, iniziamo' }).hasAttribute('disabled'))
      advance(20);
    click('Fatto, iniziamo');
    expect(me().active).toMatchObject({ sessionId: mine.id });
    expect(partner().state.active).toMatchObject({ sessionId: mine.id });

    const turns = playPair();
    realTimers();
    await settle();
    expect(turns.slice(0, 2)).toEqual(['Tu', 'Luca']);
    scan('pair summary with a minor');
    const rowLuca = screen.getByRole('region', { name: 'Luca' });
    expect(within(rowLuca).getByText(`${setsOf(theirs)} di ${setsOf(theirs)} serie`)).toBeVisible();
    fireEvent.click(within(rowLuca).getByRole('button', { name: 'Facile' }));
    expect(partner().state.endFeedback[mine.id]).toBe('easy');
    expect(me().done[mine.id]).toBe(true);
    expect(partner().state.done[mine.id]).toBe(true);
    expect(screen.getByRole('button', { name: 'Condividi' })).toBeVisible();

    expect(missingKeys).toEqual([]);
    expect(
      consoleCalls.filter((call) => !call.includes('Encountered two children with the same key')),
    ).toEqual([]);
  }, 240_000);
});

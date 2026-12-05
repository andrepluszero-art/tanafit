import { beforeEach, describe, expect, it } from 'vitest';

import { zoneOf } from '@/data';
import { hasEquipment, levelsAt, weekday } from '@/engine';
import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { actions, actionsFor, reactivatePartner } from '../actions';
import { createBackup, parseBackup, restoreBackup } from '../backup';
import { CATALOG } from '../catalog';
import { derivePlan, engineState } from '../derived';
import { createMemoryPersistence, createMemoryTables, type Persistence } from '../persistence';
import { addPhoto } from '../photos';
import {
  addPartner,
  applyPatch,
  applyPatchFor,
  deactivatePartner,
  deletePartner,
  flushStore,
  initStore,
  resetAllData,
  setViewed,
  useAppStore,
} from '../store';
import { withLevelUp } from '../transforms/sessions';

const today = '2026-10-14';
const DIFFICULTY = { beginner: 0, intermediate: 1, expert: 2 } as const;
const get = () => useAppStore.getState();
const partnerOf = () => {
  const partner = get().partner;
  if (!partner) throw new Error('no partner');
  return partner;
};

let tables = createMemoryTables();
let mine: Persistence;
let theirs: Persistence;

/** A store with the owner (intermediate, Monday-Wednesday-Friday) and no partner, on shared in-memory tables. */
async function start() {
  tables = createMemoryTables();
  mine = createMemoryPersistence(undefined, 'me', tables);
  theirs = createMemoryPersistence(undefined, 'p2', tables);
  await initStore({ persistence: mine, partnerPersistence: theirs, today });
  useAppStore.setState(createIntermediateSnapshot(today));
}

/** The partner is a beginner adult who did their first launch. */
function setUpPartner() {
  addPartner('Giulia', today);
  applyPatchFor('p2', ({ state }) => ({
    state: {
      ...state,
      setupDone: true,
      fitnessTest: { date: today, push: null, chairStand: null, bridge: null, plank: null },
      safety: { flagged: false, date: today },
      profile: {
        ...state.profile,
        age: 28,
        sex: 'female',
        levels: { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 },
      },
    },
  }));
  applyPatch(({ state }) =>
    state.partner ? { state: { ...state, partner: { ...state.partner, pairDays: [0, 2] } } } : {},
  );
}

beforeEach(start);

describe('partner registry', () => {
  it('is absent by default, with nothing stored for p2', async () => {
    expect(get().partner).toBeNull();
    expect(get().state.partner).toBeUndefined();
    expect(get().viewed).toBe('me');
    applyPatchFor('p2', ({ state }) => ({ state: { ...state, name: 'x' } }));
    await flushStore();
    expect(await theirs.load()).toBeNull();
  });

  it('adds a partner with their own state and the registry entry', async () => {
    addPartner('  Giulia  ', today);
    expect(get().state.partner).toEqual({
      personId: 'p2',
      name: 'Giulia',
      since: today,
      pairDays: [],
      active: true,
    });
    expect(partnerOf().state).toMatchObject({ personId: 'p2', name: 'Giulia', setupDone: false });
    await flushStore();
    expect((await theirs.load())?.state.name).toBe('Giulia');
    expect((await mine.load())?.state.partner?.name).toBe('Giulia');
  });

  it('ignores an empty name and a second partner', () => {
    addPartner('   ', today);
    expect(get().partner).toBeNull();
    addPartner('Giulia', today);
    addPartner('Marco', today);
    expect(get().state.partner?.name).toBe('Giulia');
  });

  it('switches off keeping the data, and on again', async () => {
    setUpPartner();
    actionsFor('p2').skipSession('2026-10-19');
    setViewed('p2');
    expect(get().viewed).toBe('p2');

    deactivatePartner();
    expect(get().state.partner?.active).toBe(false);
    expect(get().viewed).toBe('me');
    setViewed('p2');
    expect(get().viewed).toBe('me'); // not while the partner is off
    await flushStore();
    expect((await theirs.load())?.state.skipped).toEqual({ '2026-10-19': true });

    reactivatePartner();
    expect(get().state.partner?.active).toBe(true);
    expect(get().state.partner?.pairDays).toEqual([0, 2]);
    expect(partnerOf().state.skipped).toEqual({ '2026-10-19': true });
    setViewed('p2');
    expect(get().viewed).toBe('p2');
  });

  it('catches up with a block the owner started while the partner was switched off', () => {
    setUpPartner();
    const id = '2026-10-19';
    actionsFor('p2').logSet(
      id,
      derivePlan(partnerOf().state).plan.sessions[0]!.items[0]!.exerciseId,
      0,
      6,
    );
    actionsFor('p2').editPrescription(
      derivePlan(partnerOf().state).plan.sessions[0]!.items[0]!.exerciseId,
      id,
      { weight: 5, reps: 8 },
    );
    applyPatchFor('p2', ({ state }) => ({
      state: { ...state, shifts: [{ at: id, days: 1 }], loadScale: 0.9 },
    }));
    deactivatePartner();
    actions.startNextBlock(today);
    expect(get().state.block).toBe(2);
    expect(partnerOf().state.block).toBe(1); // untouched while switched off

    reactivatePartner();
    const theirs = partnerOf().state;
    expect(theirs.block).toBe(2);
    expect(theirs.overrides).toEqual({});
    expect(theirs.shifts).toEqual([]);
    expect(theirs.loadScale).toBe(1);
    expect(Object.keys(theirs.carried).length).toBeGreaterThan(0);
    expect(get().state.partner?.active).toBe(true);
  });

  it('reactivates a partner who is not behind without touching their data', () => {
    setUpPartner();
    applyPatchFor('p2', ({ state }) => ({ state: { ...state, loadScale: 0.9 } }));
    deactivatePartner();
    reactivatePartner();
    expect(partnerOf().state.loadScale).toBe(0.9);
    expect(partnerOf().state.block).toBe(1);
  });

  it('deletes the partner and every row of theirs, leaving the owner alone', async () => {
    setUpPartner();
    actionsFor('p2').completeSession('2026-10-19', []);
    actions.skipSession('2026-10-21');
    await addPhoto({ date: today, pose: 'front', image: 'data:image/jpeg;base64,AAAA' });
    await flushStore();
    expect((await theirs.load())?.history.length).toBeGreaterThan(0);

    deletePartner();
    await flushStore();
    expect(get().partner).toBeNull();
    expect(get().state.partner).toBeUndefined();
    expect(get().viewed).toBe('me');
    expect(await theirs.load()).toBeNull();
    expect(tables.history.size).toBe(0);
    expect((await mine.load())?.state.partner).toBeUndefined();
    expect((await mine.load())?.state.skipped).toEqual({ '2026-10-21': true });
    expect(await mine.listPhotos()).toHaveLength(1);
  });

  it("keeps pairDays among the owner's training days", () => {
    setUpPartner();
    actions.toggleTrainingDay(2);
    expect(get().state.schedule.days).toEqual([0, 4]);
    expect(get().state.partner?.pairDays).toEqual([0]);
    actions.toggleTrainingDay(2);
    expect(get().state.partner?.pairDays).toEqual([0]);
  });

  it('keeps pairDays among the days of the personal plan', () => {
    setUpPartner();
    actions.saveCustomDay({ weekday: 0, name: 'A', items: [] });
    actions.saveCustomDay({ weekday: 2, name: 'B', items: [] });
    actions.deleteCustomDay(2);
    expect(get().state.partner?.pairDays).toEqual([0]);
  });

  it('does not add a partner field to a state without one when a day is toggled', () => {
    actions.toggleTrainingDay(1);
    expect('partner' in get().state).toBe(false);
  });
});

describe('two people in one store', () => {
  beforeEach(async () => {
    setUpPartner();
    await flushStore();
  });

  it('loads the partner at startup only when the registry says so', async () => {
    await initStore({ persistence: mine, partnerPersistence: theirs, today });
    expect(get().partner?.state.name).toBe('Giulia');
    expect(get().viewed).toBe('me');

    const onlyMe = createMemoryPersistence(
      { state: { ...get().state, partner: undefined } },
      'me',
      createMemoryTables(),
    );
    await initStore({ persistence: onlyMe, partnerPersistence: theirs, today });
    expect(get().partner).toBeNull();
  });

  it('loads a switched-off partner too, still hidden', async () => {
    deactivatePartner();
    await flushStore();
    await initStore({ persistence: mine, partnerPersistence: theirs, today });
    expect(get().partner?.state.name).toBe('Giulia');
    expect(get().state.partner?.active).toBe(false);
  });

  it('writes the partner only to the partner and the owner only to the owner', async () => {
    const before = { me: await mine.load(), p2: await theirs.load() };
    actionsFor('p2').skipSession('2026-10-19');
    await flushStore();
    expect((await theirs.load())?.state.skipped).toEqual({ '2026-10-19': true });
    expect(await mine.load()).toEqual(before.me);

    actions.skipSession('2026-10-21');
    await flushStore();
    expect((await mine.load())?.state.skipped).toEqual({ '2026-10-21': true });
    expect((await theirs.load())?.state.skipped).toEqual({ '2026-10-19': true });
    expect(get().state.skipped).toEqual({ '2026-10-21': true });
    expect(partnerOf().state.skipped).toEqual({ '2026-10-19': true });
  });

  it('keeps history, set logs and workouts of each person apart', async () => {
    const plan = derivePlan(partnerOf().state).plan;
    const session = plan.sessions[0];
    const item = session?.items[0];
    if (!session || !item) throw new Error('no partner session');
    actionsFor('p2').logSet(session.id, item.exerciseId, 0, 5);
    actionsFor('p2').startWorkout({ kind: 'strength', sessionId: session.id }, 1);
    await flushStore();
    expect(get().setLogs).toEqual({});
    expect(get().history).toEqual([]);
    expect(get().workouts).toEqual([]);
    expect(partnerOf().setLogs[session.id]?.[item.exerciseId]?.[0]).toBe(5);
    expect(Object.keys((await theirs.load())?.setLogs ?? {})).toEqual([session.id]);
    expect((await mine.load())?.setLogs).toEqual({});
  });

  it("has no effect on the owner's plan", () => {
    const solo = createIntermediateSnapshot(today).state;
    const own = derivePlan(get().state).plan;
    expect(own.sessions.map((s) => s.items.map((i) => i.exerciseId))).toEqual(
      derivePlan({ ...solo, partner: undefined }).plan.sessions.map((s) =>
        s.items.map((i) => i.exerciseId),
      ),
    );
  });
});

describe("the partner's plan", () => {
  beforeEach(setUpPartner);

  it("is the pair plan: shared days only, own variants, the owner's session ids", () => {
    const own = derivePlan(get().state).plan;
    const pair = derivePlan(partnerOf().state).plan;
    expect(pair.sessions.length).toBeGreaterThan(0);
    expect(pair.sessions.every((s) => [0, 2].includes(weekday(s.id)))).toBe(true);
    const ownIds = new Set(own.sessions.map((s) => s.id));
    expect(pair.sessions.every((s) => ownIds.has(s.id))).toBe(true);
    // Level 0 against level 2: an easier variant in the first slot.
    const first = pair.sessions[0];
    const mineFirst = own.sessions.find((s) => s.id === first?.id);
    expect(first?.items[0]?.exerciseId).not.toBe(mineFirst?.items[0]?.exerciseId);
    expect(first?.items.some((i) => i.exerciseId === 'Chair_Sit_To_Stand')).toBe(true);
  });

  it("caches per person and follows the owner's state", () => {
    const a = derivePlan(partnerOf().state);
    const o = derivePlan(get().state);
    expect(derivePlan(partnerOf().state)).toBe(a);
    expect(derivePlan(get().state)).toBe(o);
    applyPatch(({ state }) => ({
      state: { ...state, schedule: { ...state.schedule, days: [0, 2] } },
    }));
    expect(derivePlan(partnerOf().state)).not.toBe(a);
  });

  it("records what the partner did in the partner's own history", async () => {
    const session = derivePlan(partnerOf().state).plan.sessions[0];
    const item = session?.items[0];
    if (!session || !item) throw new Error('no partner session');
    const sets = item.sets;
    for (let i = 0; i < sets; i++)
      actionsFor('p2').logSet(session.id, item.exerciseId, i, item.reps.target);
    actionsFor('p2').completeSession(session.id, []);
    await flushStore();

    expect(partnerOf().state.done[session.id]).toBe(true);
    expect(get().state.done[session.id]).toBeUndefined();
    const logged = partnerOf().history.find((h) => h.exerciseId === item.exerciseId);
    expect(logged).toMatchObject({ sessionId: session.id, sets });
    expect(get().history).toEqual([]);
    expect((await theirs.load())?.history.map((h) => h.exerciseId)).toContain(item.exerciseId);
    expect((await mine.load())?.history).toEqual([]);
  });

  it("starts the owner's next block and the active partner's with it", () => {
    const session = derivePlan(partnerOf().state).plan.sessions[0];
    const item = session?.items[0];
    if (!session || !item) throw new Error('no partner session');
    actionsFor('p2').completeSession(session.id, []);
    const carried = Object.keys(derivePlan(partnerOf().state).plan.capacity);
    expect(carried.length).toBeGreaterThan(0);

    actions.startNextBlock(today);
    expect(get().state.block).toBe(2);
    expect(partnerOf().state.block).toBe(2);
    expect(Object.keys(partnerOf().state.carried)).toEqual(expect.arrayContaining(carried));
  });

  it('leaves a switched-off partner out of the next block', () => {
    deactivatePartner();
    actions.startNextBlock(today);
    expect(partnerOf().state.block).toBe(1);
  });

  it('is not started alone by the owner without a partner', () => {
    deletePartner();
    actions.startNextBlock(today);
    expect(get().state.block).toBe(2);
    expect(get().partner).toBeNull();
  });
});

describe('backup of two people', () => {
  async function twoPeople() {
    setUpPartner();
    const session = derivePlan(partnerOf().state).plan.sessions[0];
    if (!session) throw new Error('no partner session');
    actionsFor('p2').completeSession(session.id, []);
    actions.skipSession('2026-10-21');
    await addPhoto({ date: today, pose: 'front', image: 'data:image/jpeg;base64,AAAA' });
    await flushStore();
    return session.id;
  }

  it('saves both people and restores them, photos included', async () => {
    const id = await twoPeople();
    const backup = await createBackup();
    expect(backup.format).toBe(4);
    expect(backup.people.map((p) => p.personId)).toEqual(['me', 'p2']);
    expect(backup.people[1]?.history.length).toBeGreaterThan(0);
    expect(backup.people[0]?.history).toEqual([]);
    const before = { me: get().state, p2: partnerOf() };

    await theirs.putPhoto({
      id: 'q1',
      date: today,
      pose: 'side',
      image: 'data:image/jpeg;base64,BBBB',
      createdAt: 1,
    });
    const withPhotos = await createBackup();
    expect(withPhotos.people[1]?.photos).toHaveLength(1);
    expect(withPhotos.people[0]?.photos).toHaveLength(1);

    await resetAllData(today);
    expect(get().partner).toBeNull();
    await restoreBackup(parseBackup(JSON.stringify(withPhotos)));
    await flushStore();

    expect(get().state).toEqual(before.me);
    expect(partnerOf()).toEqual(before.p2);
    expect(partnerOf().state.done[id]).toBe(true);
    expect((await theirs.load())?.state).toEqual(before.p2.state);
    expect(await theirs.listPhotos()).toHaveLength(1);
    expect(await mine.listPhotos()).toHaveLength(1);
    expect(get().viewed).toBe('me');
  });

  it('removes the partner on the device when the file has only the owner', async () => {
    const solo = await createBackup();
    await twoPeople();
    await restoreBackup(parseBackup(JSON.stringify(solo)));
    await flushStore();
    expect(get().partner).toBeNull();
    expect(get().state.partner).toBeUndefined();
    expect(await theirs.load()).toBeNull();
  });

  it('keeps a switched-off partner in the file', async () => {
    await twoPeople();
    deactivatePartner();
    const parsed = parseBackup(JSON.stringify(await createBackup()));
    expect(parsed.partner?.state.name).toBe('Giulia');
    expect(parsed.data.state.partner?.active).toBe(false);
  });

  it('drops a registry entry whose person is missing from the file, and a person without registry', async () => {
    await twoPeople();
    const backup = await createBackup();
    const [me, p2] = backup.people;
    const noPerson = parseBackup(JSON.stringify({ ...backup, people: [me] }));
    expect(noPerson.partner).toBeNull();
    expect(noPerson.data.state.partner).toBeUndefined();
    const noRegistry = parseBackup(
      JSON.stringify({
        ...backup,
        people: [{ ...me, state: { ...(me?.state as object), partner: undefined } }, p2],
      }),
    );
    expect(noRegistry.partner).toBeNull();
  });

  it('rejects unknown or repeated people and a partner state of someone else', async () => {
    await twoPeople();
    const backup = await createBackup();
    const [me, p2] = backup.people;
    for (const people of [[p2], [me, me], [me, { ...p2, personId: 'p3' }]]) {
      expect(() => parseBackup(JSON.stringify({ ...backup, people }))).toThrow(
        expect.objectContaining({ reason: 'invalid' }),
      );
    }
    const wrong = { ...p2, state: { ...(p2?.state as object), personId: 'me' } };
    expect(() => parseBackup(JSON.stringify({ ...backup, people: [me, wrong] }))).toThrow(
      expect.objectContaining({ reason: 'invalid' }),
    );
  });

  it('imports a format 3 file as the owner only and leaves the partner alone', async () => {
    const id = await twoPeople();
    const backup = await createBackup();
    const [me] = backup.people;
    const v3 = JSON.stringify({
      app: 'tanafit',
      format: 3,
      exportedAt: backup.exportedAt,
      ...me,
      // Whatever the file says about a partner is ignored.
      state: {
        ...(me?.state as object),
        loadScale: 0.8,
        schedule: { ...get().state.schedule, days: [0, 4] },
      },
    });
    const parsed = parseBackup(v3);
    expect(parsed.partner).toBeUndefined();
    const partnerBefore = partnerOf();

    await restoreBackup(parsed);
    await flushStore();
    expect(get().state.loadScale).toBe(0.8);
    // The registry stays, with the days trimmed to the restored schedule.
    expect(get().state.partner).toMatchObject({ name: 'Giulia', active: true, pairDays: [0] });
    expect(partnerOf()).toEqual(partnerBefore);
    expect(partnerOf().state.done[id]).toBe(true);
    expect((await theirs.load())?.state.name).toBe('Giulia');
  });

  it('imports a format 3 file on a device without a partner', async () => {
    const backup = await createBackup();
    const [me] = backup.people;
    const parsed = parseBackup(
      JSON.stringify({ app: 'tanafit', format: 3, exportedAt: backup.exportedAt, ...me }),
    );
    await restoreBackup(parsed);
    expect(get().partner).toBeNull();
    expect(get().state.partner).toBeUndefined();
  });

  it('still tells format 2 from format 5', async () => {
    const backup = await createBackup();
    expect(() => parseBackup(JSON.stringify({ ...backup, format: 2 }))).toThrow(
      expect.objectContaining({ reason: 'oldVersion' }),
    );
    expect(() => parseBackup(JSON.stringify({ ...backup, format: 5 }))).toThrow(
      expect.objectContaining({ reason: 'tooNew' }),
    );
  });
});

describe("the partner trains on the owner's kit", () => {
  // The owner has nothing but their body; the partner's own state still says "full gym".
  const poor = {
    equipment: {},
    equipmentConfig: createIntermediateSnapshot(today).state.equipmentConfig,
  };
  const hardestCore = () =>
    CATALOG.list
      .filter((e) => zoneOf(e) === 'core' && e.partner !== 'required' && hasEquipment(e, {}))
      .reduce((best, e) => (DIFFICULTY[e.level] >= DIFFICULTY[best.level] ? e : best));

  it('raises a level on the hardest exercise of the owner kit, not of the partner own kit', () => {
    setUpPartner();
    applyPatch(({ state }) => ({ state: { ...state, ...poor } }));
    // Sanity: the partner's own state still has the sample gym.
    expect(partnerOf().state.equipment.db).toBe(true);
    const hardest = hardestCore();
    const entry = (date: string) => ({
      sessionId: date,
      exerciseId: hardest.id,
      date,
      weight: null,
      reps: 200,
      sets: 2,
      capacity: 10,
      rating: null,
    });
    const history = [entry('2026-10-12'), entry('2026-10-14')];
    const partner = partnerOf().state;
    const twos = { push: 2, pull: 2, legs: 2, posterior: 2, core: 2 } as const;
    const intermediate = { ...partner, profile: { ...partner.profile, levels: twos } };
    const next = withLevelUp(intermediate, history, '2026-10-14');
    expect(levelsAt(next.profile, '9999-12-31').core).toBe(3);
  });

  it("engineState gives the partner the owner's kit and leaves the owner alone", () => {
    setUpPartner();
    applyPatch(({ state }) => ({ state: { ...state, ...poor } }));
    const merged = engineState(partnerOf().state);
    expect(merged.equipment).toEqual({});
    expect(merged.schedule).toEqual(get().state.schedule);
    expect(merged.personId).toBe('p2');
    expect(merged.profile).toBe(partnerOf().state.profile);
    expect(engineState(get().state)).toBe(get().state);
  });
});

describe('partner goal', () => {
  it("changes only the partner's reps and rest, not the owner's plan", () => {
    setUpPartner();
    const doses = (state: ReturnType<typeof get>['state']) =>
      derivePlan(state).plan.sessions.flatMap((s) =>
        s.items.map((item) => [item.exerciseId, item.reps, item.rest]),
      );
    const ownerBefore = doses(get().state);
    const partnerBefore = doses(partnerOf().state);
    expect(partnerOf().state.profile.goal).toBe(get().state.profile.goal);

    actionsFor('p2').setProfile({ goal: 'strength' });

    expect(partnerOf().state.profile.goal).toBe('strength');
    expect(get().state.profile.goal).not.toBe('strength');
    expect(doses(partnerOf().state)).not.toEqual(partnerBefore);
    expect(doses(get().state)).toEqual(ownerBefore);
  });
});

describe('"Oggi senza partner": the skipped session of the partner', () => {
  it('does not change the loads, capacities or levels of their other sessions', () => {
    setUpPartner();
    const loads = () =>
      derivePlan(partnerOf().state).plan.sessions.map((s) => ({
        id: s.id,
        items: s.items.map((i) => [i.exerciseId, i.prescription, i.reps, i.rest, i.sets]),
      }));
    const first = derivePlan(partnerOf().state).plan.sessions[0]!;
    const before = loads();
    const profile = partnerOf().state.profile;

    actionsFor('p2').skipSession(first.id);
    const skipped = loads();
    expect(partnerOf().state.skipped[first.id]).toBe(true);
    // Every other session is the same, to the last number; only the skipped one may differ.
    expect(skipped.filter((s) => s.id !== first.id)).toEqual(
      before.filter((s) => s.id !== first.id),
    );
    expect(partnerOf().state.profile).toEqual(profile);
    expect(partnerOf().state.done[first.id]).toBeUndefined();
    expect(partnerOf().history).toEqual([]);

    // Undone: back to the very same plan.
    actionsFor('p2').unskipSession(first.id);
    expect(loads()).toEqual(before);
    expect(partnerOf().state.skipped).toEqual({});
  });

  it('a skipped session leaves feedback and progression waiting for the next one done', () => {
    setUpPartner();
    const [first, second] = derivePlan(partnerOf().state).plan.sessions;
    if (!first || !second) throw new Error('no sessions');
    const skippedLoads = (skip: boolean) => {
      if (skip) actionsFor('p2').skipSession(second.id);
      else actionsFor('p2').unskipSession(second.id);
      return derivePlan(partnerOf().state).plan.sessions.filter((s) => s.id > second.id);
    };
    // No set logged and no feedback: skipping the second changes nothing for the later ones.
    expect(skippedLoads(true)).toEqual(skippedLoads(false));
  });
});

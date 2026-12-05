import { create } from 'zustand';

import { type HistoryEntry, type IsoDate, toIsoDate } from '@/engine';

import { createSampleSnapshot, createSampleState } from './defaults';
import { StateFormatError } from './migrations';
import {
  createMemoryPersistence,
  createMemoryTables,
  type FullData,
  type HistoryKey,
  historyKey,
  type Persistence,
  type PersonData,
} from './persistence';
import type { Partner, WorkoutLog } from './schema';
import type { Patch, Snapshot } from './types';

export type StoreStatus = 'loading' | 'ready' | 'error';

/** Whose data: the owner of the phone (`me`) or the partner of couple mode (`p2`). */
export type Person = 'me' | 'p2';

export type StoreState = Snapshot & {
  /** The partner's data; loaded only when the owner's state has a partner (active or not). */
  partner: Snapshot | null;
  /** Whose data the screens show. Not saved; `me` unless a partner is active. */
  viewed: Person;
  status: StoreStatus;
  /** Where data is kept. `memory` means nothing survives a reload. */
  storage: Persistence['kind'];
  /** Why the stored data could not be loaded, when `status` is `error`. */
  loadError: string | null;
  /** True after a write to storage failed. */
  saveFailed: boolean;
  /** True when the data of the previous version was deleted at this startup. Not saved. */
  v1Reset: boolean;
};

export const useAppStore = create<StoreState>(() => ({
  ...createSampleSnapshot(toIsoDate(new Date())),
  partner: null,
  viewed: 'me',
  status: 'loading',
  storage: 'memory',
  loadError: null,
  saveFailed: false,
  v1Reset: false,
}));

let persistence: Persistence = createMemoryPersistence();
/** Where the partner's rows (person `p2`) are kept. */
let partnerPersistence: Persistence = createMemoryPersistence();
/** All writes of both people run one after another on this chain. */
let writes: Promise<void> = Promise.resolve();
/** True while a write of a person's state document is queued but has not started yet. */
const stateSaveQueued: Record<Person, boolean> = { me: false, p2: false };

const persistenceOf = (person: Person): Persistence =>
  person === 'me' ? persistence : partnerPersistence;

function snapshotOf(store: StoreState): Snapshot {
  return {
    state: store.state,
    history: store.history,
    setLogs: store.setLogs,
    workouts: store.workouts,
  };
}

/** Runs storage writes one after another and records failures instead of throwing. */
function enqueue(write: () => Promise<void>): void {
  writes = writes.then(write).catch((error: unknown) => {
    console.error('TanaFit could not save data', error);
    useAppStore.setState({ saveFailed: true });
  });
}

/**
 * Queues a write of the state document. Writes start right away, so closing
 * the page a moment after an edit does not lose it; edits that arrive while a
 * write is already queued are covered by that write.
 */
function queueStateSave(person: Person): void {
  if (stateSaveQueued[person]) return;
  stateSaveQueued[person] = true;
  const target = persistenceOf(person);
  enqueue(() => {
    stateSaveQueued[person] = false;
    const store = useAppStore.getState();
    const state = person === 'me' ? store.state : store.partner?.state;
    return state ? target.saveState(state) : Promise.resolve();
  });
}

function historyChanges(
  previous: readonly HistoryEntry[],
  next: readonly HistoryEntry[],
): { put: HistoryEntry[]; remove: HistoryKey[] } {
  const before = new Map(previous.map((entry) => [historyKey(entry).join('|'), entry]));
  const put: HistoryEntry[] = [];
  for (const entry of next) {
    const key = historyKey(entry).join('|');
    if (before.get(key) !== entry) put.push(entry);
    before.delete(key);
  }
  return { put, remove: [...before.values()].map(historyKey) };
}

function workoutChanges(
  previous: readonly WorkoutLog[],
  next: readonly WorkoutLog[],
): { put: WorkoutLog[]; remove: string[] } {
  const before = new Map(previous.map((w) => [w.id, w]));
  const put: WorkoutLog[] = [];
  for (const w of next) {
    if (before.get(w.id) !== w) put.push(w);
    before.delete(w.id);
  }
  return { put, remove: [...before.keys()] };
}

/** Writes whatever differs between two snapshots to storage. */
function persistChanges(person: Person, previous: Snapshot, next: Snapshot): void {
  const target = persistenceOf(person);

  if (next.state !== previous.state) queueStateSave(person);

  if (next.history !== previous.history) {
    const { put, remove } = historyChanges(previous.history, next.history);
    if (put.length > 0) enqueue(() => target.putHistory(put));
    if (remove.length > 0) enqueue(() => target.deleteHistory(remove));
  }

  if (next.workouts !== previous.workouts) {
    const { put, remove } = workoutChanges(previous.workouts, next.workouts);
    for (const w of put) enqueue(() => target.putWorkout(w));
    for (const id of remove) enqueue(() => target.deleteWorkout(id));
  }

  if (next.setLogs !== previous.setLogs) {
    const sessionIds = new Set([...Object.keys(previous.setLogs), ...Object.keys(next.setLogs)]);
    for (const sessionId of sessionIds) {
      const sets = next.setLogs[sessionId];
      if (sets === previous.setLogs[sessionId]) continue;
      if (sets) enqueue(() => target.putSetLog({ sessionId, sets }));
      else enqueue(() => target.deleteSetLog(sessionId));
    }
  }
}

/**
 * Loads the stored data into the store. Call once at startup.
 *
 * - First launch: the sample profile is shown and nothing is written until
 *   the user changes something.
 * - Unreadable data (corrupt, or saved by a newer app): the store goes into
 *   the `error` state and never overwrites what is stored.
 * - Storage unavailable (for example blocked site data): the app keeps
 *   working in memory and `storage` reports it.
 */
export async function initStore(options: {
  persistence: Persistence;
  /** Storage of the partner (person `p2`); in memory when omitted. */
  partnerPersistence?: Persistence;
  today: IsoDate;
  /** Whether the previous version's database was just deleted. */
  v1Reset?: boolean;
}): Promise<void> {
  await writes;
  stateSaveQueued.me = false;
  stateSaveQueued.p2 = false;
  persistence = options.persistence;
  partnerPersistence = options.partnerPersistence ?? createMemoryPersistence(undefined, 'p2');
  const base = {
    loadError: null,
    saveFailed: false,
    v1Reset: options.v1Reset ?? false,
    viewed: 'me',
  } as const;

  try {
    const stored = await persistence.load();
    const partner = stored?.state.partner ? await loadPartner() : null;
    useAppStore.setState({
      ...(stored ?? createSampleSnapshot(options.today)),
      partner,
      ...base,
      status: 'ready',
      storage: persistence.kind,
    });
  } catch (error) {
    if (error instanceof StateFormatError) {
      useAppStore.setState({ ...base, partner: null, status: 'error', loadError: error.message });
      return;
    }
    console.warn('TanaFit cannot use IndexedDB, data is kept in memory only', error);
    const tables = createMemoryTables();
    persistence = createMemoryPersistence(undefined, 'me', tables);
    partnerPersistence = createMemoryPersistence(undefined, 'p2', tables);
    useAppStore.setState({
      ...createSampleSnapshot(options.today),
      partner: null,
      ...base,
      status: 'ready',
      storage: 'memory',
    });
  }
}

/** Reads the partner's rows. A partner whose data cannot be read stays out: nothing of it is ever overwritten. */
async function loadPartner(): Promise<Snapshot | null> {
  try {
    return await partnerPersistence.load();
  } catch (error) {
    console.warn('TanaFit cannot read the partner data', error);
    return null;
  }
}

/**
 * Applies a change to one person's data and persists it. `recipe` receives
 * that person's current snapshot and returns the parts that changed; it must
 * not mutate its argument. Ignored until the store is ready, and for `p2`
 * when there is no partner.
 */
export function applyPatchFor(person: Person, recipe: (snapshot: Snapshot) => Patch): void {
  const store = useAppStore.getState();
  if (store.status !== 'ready') return;
  const previous = person === 'me' ? snapshotOf(store) : store.partner;
  if (!previous) return;
  const patch = recipe(previous);
  const next = { ...previous, ...patch };
  useAppStore.setState(person === 'me' ? patch : { partner: next });
  persistChanges(person, previous, next);
}

/** Applies a change to the owner's data (see {@link applyPatchFor}). */
export function applyPatch(recipe: (snapshot: Snapshot) => Patch): void {
  applyPatchFor('me', recipe);
}

/**
 * Adds the partner of couple mode: a new person with their own data (the sample profile with their
 * name, to be filled in like a first launch) and the registry entry in the owner's state. Ignored
 * when there already is a partner, active or not (reactivate or delete it first).
 */
export function addPartner(name: string, today: IsoDate): void {
  const store = useAppStore.getState();
  const clean = name.trim().slice(0, 30);
  if (store.status !== 'ready' || store.state.partner || !clean) return;
  // No sample body weight: the partner's calories need their own (without it there are none).
  const state = {
    ...createSampleState(today),
    personId: 'p2' as const,
    name: clean,
    bodyWeights: [],
  };
  const target = partnerPersistence;
  // Rows left by an earlier partner are unreachable (there is no registry entry): start clean.
  enqueue(async () => {
    await target.clear();
    await target.saveState(state);
  });
  useAppStore.setState({ partner: { ...createSampleSnapshot(today), state } });
  setRegistry({ personId: 'p2', name: clean, since: today, pairDays: [], active: true });
}

/** Replaces the registry entry of the owner's state (and goes back to the owner's data when the partner is not active). */
function setRegistry(partner: Partner | null): void {
  applyPatchFor('me', ({ state }) => ({ state: { ...state, partner } }));
  if (!partner?.active) useAppStore.setState({ viewed: 'me' });
}

/** Switches the partner off but keeps their data; everything about the couple becomes invisible. */
export function deactivatePartner(): void {
  const partner = useAppStore.getState().state.partner;
  if (partner) setRegistry({ ...partner, active: false });
}

/** Switches a partner that was off back on, as it is (see `reactivatePartner` in the actions). */
export function activatePartner(): void {
  const partner = useAppStore.getState().state.partner;
  if (partner) setRegistry({ ...partner, active: true });
}

/** Renames the partner (in the registry and in their own data). */
export function renamePartner(name: string): void {
  const partner = useAppStore.getState().state.partner;
  const clean = name.trim().slice(0, 30);
  if (!partner || !clean) return;
  applyPatchFor('p2', ({ state }) => ({ state: { ...state, name: clean } }));
  setRegistry({ ...partner, name: clean });
}

/**
 * Chooses the weekdays trained together. Only the owner's training days count: any other day is
 * dropped.
 */
export function setPairDays(days: readonly number[], trainingDays: readonly number[]): void {
  const partner = useAppStore.getState().state.partner;
  if (!partner) return;
  const pairDays = [...new Set(days)].filter((d) => trainingDays.includes(d)).sort((a, b) => a - b);
  setRegistry({ ...partner, pairDays });
}

/** Deletes the partner and all of their data. */
export function deletePartner(): void {
  const store = useAppStore.getState();
  if (store.status !== 'ready' || !store.state.partner) return;
  const target = partnerPersistence;
  enqueue(() => target.clear());
  useAppStore.setState({ partner: null, viewed: 'me' });
  const { partner: _removed, ...rest } = store.state;
  applyPatchFor('me', () => ({ state: rest }));
}

/** Chooses whose data the screens show; only the owner's unless the partner is active. */
export function setViewed(person: Person): void {
  const { state, partner } = useAppStore.getState();
  useAppStore.setState({
    viewed: person === 'p2' && partner && state.partner?.active ? 'p2' : 'me',
  });
}

/** Resolves when every pending write has reached storage. */
export async function flushStore(): Promise<void> {
  // A write can queue another one while it runs, so wait until the queue is quiet.
  let settled: Promise<void>;
  do {
    settled = writes;
    await settled;
  } while (settled !== writes);
}

/**
 * Replaces everything with the given data (used when importing a backup). `partner`: the partner's
 * data to restore, `null` to delete the partner's data, absent to leave it as it is.
 */
export async function restoreData(data: FullData, partner?: FullData | null): Promise<void> {
  await flushStore();
  // One step for both people: either everything is replaced or nothing changes. The in-memory
  // store follows only once the storage has committed.
  const entries: PersonData[] = [{ personId: 'me', data }];
  if (partner !== undefined) entries.push({ personId: 'p2', data: partner });
  if (entries.length === 1 || persistence.store === partnerPersistence.store) {
    await persistence.replaceMany(entries);
  } else {
    // Two separate memory stores (tests): the owner's first, then the partner's.
    await persistence.replaceMany([entries[0]!]);
    await partnerPersistence.replaceMany([entries[1]!]);
  }
  useAppStore.setState({
    state: data.state,
    history: data.history,
    setLogs: data.setLogs,
    workouts: data.workouts,
    ...(partner !== undefined && {
      partner: partner && {
        state: partner.state,
        history: partner.history,
        setLogs: partner.setLogs,
        workouts: partner.workouts,
      },
    }),
    viewed: 'me',
    status: 'ready',
    loadError: null,
    saveFailed: false,
  });
}

/** Deletes all stored data and returns to the sample profile. */
export async function resetAllData(today: IsoDate): Promise<void> {
  await flushStore();
  await persistence.clear();
  await partnerPersistence.clear();
  useAppStore.setState({
    ...createSampleSnapshot(today),
    partner: null,
    viewed: 'me',
    status: 'ready',
    loadError: null,
    saveFailed: false,
  });
}

/** The storage port currently in use (for features that manage their own data, like photos). */
export function getPersistence(): Persistence {
  return persistence;
}

/** The storage of the partner (person `p2`). */
export function getPartnerPersistence(): Persistence {
  return partnerPersistence;
}

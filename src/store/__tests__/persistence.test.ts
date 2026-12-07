import 'fake-indexeddb/auto';

import { afterEach, describe, expect, it } from 'vitest';

import type { HistoryEntry } from '@/engine';

import { TanafitDb } from '../db';
import { createSampleState } from '../defaults';
import { StateFormatError } from '../migrations';
import {
  createDexiePersistence,
  createMemoryPersistence,
  createMemoryTables,
  fromSetLogs,
  type Persistence,
  toSetLogs,
} from '../persistence';
import type { Photo, WorkoutLog } from '../schema';

const state = createSampleState('2026-10-12');

function entry(exerciseId: string, sessionId: string, capacity = 30): HistoryEntry {
  return {
    sessionId,
    exerciseId,
    date: sessionId,
    weight: 20,
    reps: 10,
    sets: 3,
    capacity,
    rating: null,
  };
}

function photo(id: string, image = `data:image/jpeg;base64,${id}`): Photo {
  return { id, date: '2026-10-12', pose: 'front', image, createdAt: 1 };
}

const workout = (id: string): WorkoutLog => ({
  id,
  kind: 'cardio',
  date: '2026-10-12',
  startedAt: 1,
  minutes: 30,
  activity: 'run',
  rpe: 6,
  kcal: 300,
});

let counter = 0;
const databases: TanafitDb[] = [];

const implementations: [string, () => Persistence][] = [
  ['memory', () => createMemoryPersistence()],
  [
    'IndexedDB',
    () => {
      const db = new TanafitDb(`tanafit-test-${counter++}`);
      databases.push(db);
      return createDexiePersistence(db);
    },
  ],
];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.delete()));
});

describe.each(implementations)('%s persistence', (_name, create) => {
  it('has nothing stored on first launch', async () => {
    expect(await create().load()).toBeNull();
  });

  it('saves and loads the state document', async () => {
    const persistence = create();
    await persistence.saveState(state);
    await persistence.saveState({ ...state, block: 2 });
    expect((await persistence.load())?.state).toEqual({ ...state, block: 2 });
  });

  it('upserts and deletes history by exercise and session', async () => {
    const persistence = create();
    await persistence.saveState(state);
    await persistence.putHistory([entry('Plank', '2026-10-12'), entry('Pushups', '2026-10-12')]);
    await persistence.putHistory([entry('Plank', '2026-10-12', 99), entry('Plank', '2026-10-14')]);
    await persistence.deleteHistory([['Pushups', '2026-10-12']]);

    const history = (await persistence.load())?.history ?? [];
    expect(history.map((e) => [e.exerciseId, e.sessionId, e.capacity]).sort()).toEqual([
      ['Plank', '2026-10-12', 99],
      ['Plank', '2026-10-14', 30],
    ]);
  });

  it('stores set logs per session', async () => {
    const persistence = create();
    await persistence.saveState(state);
    await persistence.putSetLog({ sessionId: '2026-10-12', sets: { Plank: [10] } });
    await persistence.putSetLog({ sessionId: '2026-10-12', sets: { Plank: [10, 10] } });
    await persistence.putSetLog({ sessionId: '2026-10-14', sets: { Pushups: [10, null] } });
    await persistence.deleteSetLog('2026-10-14');

    expect((await persistence.load())?.setLogs).toEqual({ '2026-10-12': { Plank: [10, 10] } });
  });

  it('stores photos separately from the snapshot', async () => {
    const persistence = create();
    await persistence.putPhoto(photo('a'));
    await persistence.putPhoto(photo('b'));
    await persistence.deletePhoto('a');
    expect((await persistence.listPhotos()).map((p) => p.id)).toEqual(['b']);
    expect(await persistence.load()).toBeNull();
  });

  it('restores a full data set, replacing the snapshot and merging photos', async () => {
    const persistence = create();
    await persistence.saveState(state);
    await persistence.putHistory([entry('Plank', '2026-10-12')]);
    await persistence.putSetLog({ sessionId: '2026-10-12', sets: { Plank: [10] } });
    await persistence.putPhoto(photo('kept'));
    await persistence.putWorkout(workout('c:1'));

    await persistence.restore({
      state: { ...state, block: 3 },
      history: [entry('Pushups', '2026-10-19')],
      setLogs: { '2026-10-19': { Pushups: [10] } },
      workouts: [workout('c:2')],
      photos: [photo('imported')],
    });

    const loaded = await persistence.load();
    expect(loaded?.state.block).toBe(3);
    expect(loaded?.history.map((e) => e.exerciseId)).toEqual(['Pushups']);
    expect(loaded?.workouts.map((w) => w.id)).toEqual(['c:2']);
    expect(loaded?.setLogs).toEqual({ '2026-10-19': { Pushups: [10] } });
    expect((await persistence.listPhotos()).map((p) => p.id).sort()).toEqual(['imported', 'kept']);
  });

  it('restores no photo twice: same id or same day, pose and image', async () => {
    const persistence = create();
    await persistence.saveState(state);
    await persistence.putPhoto(photo('kept', 'data:image/jpeg;base64,SAME'));
    await persistence.putPhoto(photo('again'));

    await persistence.restore({
      state,
      history: [],
      setLogs: {},
      workouts: [],
      photos: [
        photo('copy', 'data:image/jpeg;base64,SAME'),
        photo('again'),
        photo('new', 'data:image/jpeg;base64,NEW'),
        photo('new-twice', 'data:image/jpeg;base64,NEW'),
        { ...photo('other-pose', 'data:image/jpeg;base64,SAME'), pose: 'side' },
      ],
    });

    expect((await persistence.listPhotos()).map((p) => p.id).sort()).toEqual([
      'again',
      'kept',
      'new',
      'other-pose',
    ]);
  });

  it('clears everything', async () => {
    const persistence = create();
    await persistence.saveState(state);
    await persistence.putHistory([entry('Plank', '2026-10-12')]);
    await persistence.putPhoto(photo('a'));
    await persistence.clear();
    expect(await persistence.load()).toBeNull();
    expect(await persistence.listPhotos()).toEqual([]);
  });

  it('refuses to load a state document it cannot read', async () => {
    const persistence = create();
    await persistence.saveState({ ...state, version: 99 } as never);
    await expect(persistence.load()).rejects.toBeInstanceOf(StateFormatError);
  });
});

describe('IndexedDB persistence', () => {
  it('skips damaged rows instead of failing the whole load', async () => {
    const db = new TanafitDb(`tanafit-test-${counter++}`);
    databases.push(db);
    const persistence = createDexiePersistence(db);
    const mine = { personId: 'me' };
    await persistence.saveState(state);
    await db.history.bulkPut([
      { ...entry('Plank', '2026-10-12'), ...mine },
      { ...entry('Pushups', '2026-10-12'), ...mine, sets: 'three' } as never,
    ]);
    await db.photos.bulkPut([
      { ...photo('ok'), ...mine },
      { ...photo('bad'), ...mine, image: 'not-a-data-url' },
    ]);

    expect((await persistence.load())?.history.map((e) => e.exerciseId)).toEqual(['Plank']);
    expect((await persistence.listPhotos()).map((p) => p.id)).toEqual(['ok']);
  });
});

describe('per person', () => {
  const sharedMemory = createMemoryTables();
  const dexieDb = () => {
    const db = new TanafitDb(`tanafit-test-${counter++}`);
    databases.push(db);
    return db;
  };
  const pairs: [string, () => [Persistence, Persistence]][] = [
    [
      'memory',
      () => [
        createMemoryPersistence(undefined, 'me', sharedMemory),
        createMemoryPersistence(undefined, 'p2', sharedMemory),
      ],
    ],
    [
      'IndexedDB',
      () => {
        const db = dexieDb();
        return [createDexiePersistence(db, 'me'), createDexiePersistence(db, 'p2')];
      },
    ],
  ];

  async function fillBoth(a: Persistence, b: Persistence) {
    for (const [p, id] of [
      [a, 'a'],
      [b, 'b'],
    ] as const) {
      await p.saveState({ ...state, personId: p === a ? 'me' : 'p2' });
      await p.putHistory([entry('Plank', '2026-10-12', id === 'a' ? 10 : 20)]);
      await p.putSetLog({ sessionId: '2026-10-12', sets: { Plank: [id === 'a' ? 5 : 6] } });
      await p.putWorkout(workout(id));
      await p.putPhoto(photo(id));
    }
  }

  it.each(pairs)('%s: two people do not see each other rows', async (_n, make) => {
    const [a, b] = make();
    await fillBoth(a, b);
    const [la, lb] = await Promise.all([a.load(), b.load()]);
    expect(la?.history.map((e) => e.capacity)).toEqual([10]);
    expect(lb?.history.map((e) => e.capacity)).toEqual([20]);
    expect(la?.setLogs).toEqual({ '2026-10-12': { Plank: [5] } });
    expect(lb?.setLogs).toEqual({ '2026-10-12': { Plank: [6] } });
    expect(la?.workouts.map((w) => w.id)).toEqual(['a']);
    expect(lb?.workouts.map((w) => w.id)).toEqual(['b']);
    expect((await a.listPhotos()).map((p) => p.id)).toEqual(['a']);
    expect((await b.listPhotos()).map((p) => p.id)).toEqual(['b']);
  });

  it.each(pairs)('%s: restore and clear of one person leave the other intact', async (_n, make) => {
    const [a, b] = make();
    await fillBoth(a, b);
    await a.restore({
      state,
      history: [],
      setLogs: {},
      workouts: [],
      photos: [photo('a2')],
    });
    let lb = await b.load();
    expect(lb?.history).toHaveLength(1);
    expect(lb?.workouts).toHaveLength(1);
    expect(Object.keys(lb?.setLogs ?? {})).toHaveLength(1);
    expect((await a.listPhotos()).map((p) => p.id).sort()).toEqual(['a', 'a2']);

    await a.clear();
    expect(await a.load()).toBeNull();
    expect(await a.listPhotos()).toEqual([]);
    lb = await b.load();
    expect(lb?.history).toHaveLength(1);
    expect((await b.listPhotos()).map((p) => p.id)).toEqual(['b']);
  });
});

describe('set log conversion', () => {
  it('round-trips between rows and the in-memory map', () => {
    const logs = { '2026-10-12': { Plank: [10, null] }, '2026-10-14': {} };
    expect(toSetLogs(fromSetLogs(logs))).toEqual(logs);
  });
});

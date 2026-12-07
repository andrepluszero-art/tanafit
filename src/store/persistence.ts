import type { Table } from 'dexie';

import type { HistoryEntry } from '@/engine';

import type { Row, TanafitDb } from './db';
import { migrateState } from './migrations';
import {
  type AppState,
  HistoryEntrySchema,
  type Photo,
  PhotoSchema,
  type SetLog,
  SetLogSchema,
  type WorkoutLog,
  WorkoutLogSchema,
} from './schema';
import type { SetLogs, Snapshot } from './types';

/** Everything that can be written to a backup file or restored from one. */
export type FullData = Snapshot & { photos: Photo[] };

/**
 * Storage port of the store. The app talks to IndexedDB through Dexie; tests
 * and browsers without IndexedDB use the in-memory implementation.
 */
export type Persistence = {
  readonly kind: 'indexeddb' | 'memory';
  /** Reads the stored snapshot, or null on first launch. Throws on corrupt data. */
  load(): Promise<Snapshot | null>;
  saveState(state: AppState): Promise<void>;
  putHistory(entries: readonly HistoryEntry[]): Promise<void>;
  deleteHistory(keys: readonly HistoryKey[]): Promise<void>;
  putSetLog(log: SetLog): Promise<void>;
  deleteSetLog(sessionId: string): Promise<void>;
  putWorkout(workout: WorkoutLog): Promise<void>;
  deleteWorkout(id: string): Promise<void>;
  listPhotos(): Promise<Photo[]>;
  putPhoto(photo: Photo): Promise<void>;
  deletePhoto(id: string): Promise<void>;
  /** Replaces the state, history, set logs and workouts, and adds or replaces the given photos. */
  restore(data: FullData): Promise<void>;
  /** Deletes everything. */
  clear(): Promise<void>;
  /** What the rows live in (the database, the tables): people on the same one can be written together. */
  readonly store: object;
  /**
   * Replaces the data of several people (null deletes a person's data) in ONE step: either all of
   * it is replaced or nothing changes. People are named by id (`me`, `p2`).
   */
  replaceMany(entries: readonly PersonData[]): Promise<void>;
};

export type PersonData = { personId: string; data: FullData | null };

/** Key of a history row within one person's data. */
export type HistoryKey = [exerciseId: string, sessionId: string];

export function historyKey(entry: Pick<HistoryEntry, 'exerciseId' | 'sessionId'>): HistoryKey {
  return [entry.exerciseId, entry.sessionId];
}

export const DEFAULT_PERSON = 'me';

const own = <T>(row: Row<T>): T => {
  const { personId: _personId, ...rest } = row;
  return rest as T;
};

export function toSetLogs(rows: readonly SetLog[]): SetLogs {
  return Object.fromEntries(rows.map((row) => [row.sessionId, row.sets]));
}

export function fromSetLogs(logs: SetLogs): SetLog[] {
  return Object.entries(logs).map(([sessionId, sets]) => ({ sessionId, sets }));
}

/** Drops rows that do not match the schema instead of failing the whole load. */
function keepValid<T>(
  rows: readonly unknown[],
  schema: { safeParse(v: unknown): { success: boolean; data?: T } },
): T[] {
  const valid: T[] = [];
  for (const row of rows) {
    const result = schema.safeParse(row);
    if (result.success && result.data !== undefined) valid.push(result.data);
  }
  return valid;
}

/**
 * The photos of a backup that are not on the phone yet. A photo is the same when it has the same
 * id (it is simply written again) or the same day, pose and image: then the one on the phone stays.
 * A backup that holds the same picture twice brings it once.
 */
export function photosToRestore(onPhone: readonly Photo[], incoming: readonly Photo[]): Photo[] {
  const seen = new Set(onPhone.map(photoKey));
  const ids = new Set(onPhone.map((p) => p.id));
  const result: Photo[] = [];
  for (const photo of incoming) {
    const key = photoKey(photo);
    if (!ids.has(photo.id) && seen.has(key)) continue;
    seen.add(key);
    ids.add(photo.id);
    result.push(photo);
  }
  return result;
}

function photoKey(photo: Photo): string {
  return `${photo.date}|${photo.pose}|${photo.image}`;
}

export function createDexiePersistence(db: TanafitDb, personId = DEFAULT_PERSON): Persistence {
  const mine = { personId };
  const rows = <T>(items: readonly T[]): Row<T>[] => items.map((item) => ({ ...item, ...mine }));
  const ofPerson = <T, K>(table: Table<Row<T>, K>) => table.where('personId').equals(personId);

  async function replaceMany(entries: readonly PersonData[]): Promise<void> {
    // One transaction over every table: an error anywhere undoes all of it.
    await db.transaction(
      'rw',
      db.state,
      db.history,
      db.setLogs,
      db.photos,
      db.workouts,
      async () => {
        for (const { personId: id, data } of entries) {
          const of = <T, K>(table: Table<Row<T>, K>) => table.where('personId').equals(id);
          const owned = <T>(items: readonly T[]): Row<T>[] =>
            items.map((item) => ({ ...item, personId: id }));
          await Promise.all([
            of(db.history).delete(),
            of(db.setLogs).delete(),
            of(db.workouts).delete(),
          ]);
          if (!data) {
            await Promise.all([db.state.delete(id), of(db.photos).delete()]);
            continue;
          }
          await db.state.put({ id, data: data.state, updatedAt: Date.now() });
          await db.history.bulkPut(owned(data.history));
          await db.setLogs.bulkPut(owned(fromSetLogs(data.setLogs)));
          await db.workouts.bulkPut(owned(data.workouts));
          const onPhone = await of(db.photos).toArray();
          await db.photos.bulkPut(owned(photosToRestore(onPhone, data.photos)));
        }
      },
    );
  }

  return {
    kind: 'indexeddb',

    async load() {
      const [row, history, setLogs, workouts] = await Promise.all([
        db.state.get(personId),
        ofPerson(db.history).toArray(),
        ofPerson(db.setLogs).toArray(),
        ofPerson(db.workouts).toArray(),
      ]);
      if (!row) return null;
      return {
        state: migrateState(row.data),
        history: keepValid(history, HistoryEntrySchema),
        setLogs: toSetLogs(keepValid(setLogs, SetLogSchema)),
        workouts: keepValid(workouts, WorkoutLogSchema),
      };
    },

    async saveState(state) {
      await db.state.put({ id: personId, data: state, updatedAt: Date.now() });
    },

    async putHistory(entries) {
      await db.history.bulkPut(rows(entries));
    },

    async deleteHistory(keys) {
      await db.history.bulkDelete(
        keys.map(([exerciseId, sessionId]) => [personId, exerciseId, sessionId]),
      );
    },

    async putSetLog(log) {
      await db.setLogs.put({ ...log, ...mine });
    },

    async deleteSetLog(sessionId) {
      await db.setLogs.delete([personId, sessionId]);
    },

    async putWorkout(workout) {
      await db.workouts.put({ ...workout, ...mine });
    },

    async deleteWorkout(id) {
      await db.workouts.delete([personId, id]);
    },

    async listPhotos() {
      return keepValid(await ofPerson(db.photos).toArray(), PhotoSchema);
    },

    async putPhoto(photo) {
      await db.photos.put({ ...photo, ...mine });
    },

    async deletePhoto(id) {
      await db.photos.delete(id);
    },

    async restore(data) {
      await replaceMany([{ personId, data }]);
    },

    store: db,

    replaceMany,

    async clear() {
      await db.transaction(
        'rw',
        db.state,
        db.history,
        db.setLogs,
        db.photos,
        db.workouts,
        async () => {
          await Promise.all([
            db.state.delete(personId),
            ofPerson(db.history).delete(),
            ofPerson(db.setLogs).delete(),
            ofPerson(db.photos).delete(),
            ofPerson(db.workouts).delete(),
          ]);
        },
      );
    },
  };
}

/** The tables of the in-memory storage. Pass the same one to several people to share it. */
export function createMemoryTables() {
  return {
    state: new Map<string, AppState>(),
    history: new Map<string, Row<HistoryEntry>>(),
    setLogs: new Map<string, Row<SetLog>>(),
    workouts: new Map<string, Row<WorkoutLog>>(),
    photos: new Map<string, Row<Photo>>(),
  };
}

/** Keeps everything in memory. Used by tests and when IndexedDB is unavailable. */
export function createMemoryPersistence(
  initial?: Partial<FullData>,
  personId = DEFAULT_PERSON,
  tables = createMemoryTables(),
): Persistence {
  const mine = { personId };
  const k = (...parts: string[]) => [personId, ...parts].join('|');
  const mineOf = <T>(table: Map<string, Row<T>>): Row<T>[] =>
    [...table.values()].filter((row) => row.personId === personId);
  const dropMine = <T>(table: Map<string, Row<T>>) => {
    for (const [key, row] of table) if (row.personId === personId) table.delete(key);
  };
  const putHistory = (entry: HistoryEntry) =>
    tables.history.set(k(...historyKey(entry)), { ...entry, ...mine });
  const putSetLog = (log: SetLog) => tables.setLogs.set(k(log.sessionId), { ...log, ...mine });
  const putWorkout = (w: WorkoutLog) => tables.workouts.set(k(w.id), { ...w, ...mine });
  const putPhoto = (p: Photo) => tables.photos.set(p.id, { ...p, ...mine });

  if (initial?.state) tables.state.set(personId, initial.state);
  initial?.history?.forEach(putHistory);
  fromSetLogs(initial?.setLogs ?? {}).forEach(putSetLog);
  initial?.workouts?.forEach(putWorkout);
  initial?.photos?.forEach(putPhoto);

  function replaceMany(entries: readonly PersonData[]): Promise<void> {
    // Everything is applied or, on an error, put back as it was.
    const before = Object.values(tables).map((table) => new Map<string, unknown>(table));
    try {
      for (const { personId: id, data } of entries) {
        for (const table of [tables.history, tables.setLogs, tables.workouts]) {
          for (const [key, row] of table) if (row.personId === id) table.delete(key);
        }
        if (!data) {
          tables.state.delete(id);
          for (const [key, row] of tables.photos)
            if (row.personId === id) tables.photos.delete(key);
          continue;
        }
        const owned = { personId: id };
        const kk = (...parts: string[]) => [id, ...parts].join('|');
        tables.state.set(id, data.state);
        for (const e of data.history) tables.history.set(kk(...historyKey(e)), { ...e, ...owned });
        for (const l of fromSetLogs(data.setLogs))
          tables.setLogs.set(kk(l.sessionId), { ...l, ...owned });
        for (const w of data.workouts) tables.workouts.set(kk(w.id), { ...w, ...owned });
        const onPhone = [...tables.photos.values()].filter((row) => row.personId === id);
        for (const ph of photosToRestore(onPhone, data.photos))
          tables.photos.set(ph.id, { ...ph, ...owned });
      }
      return Promise.resolve();
    } catch (error) {
      Object.values(tables).forEach((table, n) => {
        const map = table as Map<string, unknown>;
        map.clear();
        for (const [key, value] of before[n]!) map.set(key, value);
      });
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  return {
    kind: 'memory',

    // eslint-disable-next-line @typescript-eslint/require-await -- async so a bad document rejects
    async load() {
      const state = tables.state.get(personId);
      if (!state) return null;
      return {
        state: migrateState(state),
        history: mineOf(tables.history).map(own),
        setLogs: toSetLogs(mineOf(tables.setLogs).map(own)),
        workouts: mineOf(tables.workouts).map(own),
      };
    },

    saveState(next) {
      tables.state.set(personId, next);
      return Promise.resolve();
    },

    putHistory(entries) {
      entries.forEach(putHistory);
      return Promise.resolve();
    },

    deleteHistory(keys) {
      for (const key of keys) tables.history.delete(k(...key));
      return Promise.resolve();
    },

    putSetLog(log) {
      putSetLog(log);
      return Promise.resolve();
    },

    deleteSetLog(sessionId) {
      tables.setLogs.delete(k(sessionId));
      return Promise.resolve();
    },

    putWorkout(workout) {
      putWorkout(workout);
      return Promise.resolve();
    },

    deleteWorkout(id) {
      tables.workouts.delete(k(id));
      return Promise.resolve();
    },

    listPhotos: () => Promise.resolve(mineOf(tables.photos).map(own)),

    putPhoto(photo) {
      putPhoto(photo);
      return Promise.resolve();
    },

    deletePhoto(id) {
      tables.photos.delete(id);
      return Promise.resolve();
    },

    restore(data) {
      return replaceMany([{ personId, data }]);
    },

    store: tables,

    replaceMany,

    clear() {
      tables.state.delete(personId);
      for (const table of [tables.history, tables.setLogs, tables.workouts, tables.photos]) {
        dropMine(table as Map<string, Row<unknown>>);
      }
      return Promise.resolve();
    },
  };
}

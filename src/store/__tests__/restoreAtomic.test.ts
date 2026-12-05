import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { actionsFor } from '../actions';
import { createBackup, parseBackup, restoreBackup } from '../backup';
import { type StateRow, TanafitDb } from '../db';
import {
  createDexiePersistence,
  createMemoryPersistence,
  createMemoryTables,
  type Persistence,
} from '../persistence';
import { addPartner, applyPatchFor, flushStore, initStore, useAppStore } from '../store';

const today = '2026-10-14';
const get = () => useAppStore.getState();

/** Two people with data of their own; returns the backup text of that moment. */
async function twoPeople(mine: Persistence, theirs: Persistence): Promise<string> {
  await initStore({ persistence: mine, partnerPersistence: theirs, today });
  useAppStore.setState(createIntermediateSnapshot(today));
  addPartner('Giulia', today);
  applyPatchFor('p2', ({ state }) => ({ state: { ...state, name: 'Giulia' } }));
  await flushStore();
  return JSON.stringify(await createBackup());
}

/** The two people as stored, to compare before and after. */
async function stored(mine: Persistence, theirs: Persistence) {
  await flushStore();
  return { me: await mine.load(), p2: await theirs.load() };
}

describe('ripristino del backup: tutto o niente', () => {
  describe('IndexedDB', () => {
    let db: TanafitDb;
    let mine: Persistence;
    let theirs: Persistence;

    beforeEach(() => {
      db = new TanafitDb(`atomic-${Math.random()}`);
      mine = createDexiePersistence(db);
      theirs = createDexiePersistence(db, 'p2');
    });
    afterEach(() => {
      vi.restoreAllMocks();
      db.close();
    });

    it('con un errore a metà (scrittura del partner) non cambia nulla', async () => {
      const text = await twoPeople(mine, theirs);
      // The backup is older than the present: the present gets a mark that a restore would erase.
      actionsFor('me').setLoadScale(0.7);
      applyPatchFor('p2', ({ state }) => ({ state: { ...state, name: 'Giulietta' } }));
      const before = await stored(mine, theirs);
      const storeBefore = { me: get().state, p2: get().partner?.state };

      const put = db.state.put.bind(db.state);
      vi.spyOn(db.state, 'put').mockImplementation(((row: StateRow) => {
        if (row.id === 'p2') return Promise.reject(new Error('boom'));
        return put(row);
      }) as never);
      await expect(restoreBackup(parseBackup(text))).rejects.toThrow('boom');
      vi.restoreAllMocks();

      expect(await stored(mine, theirs)).toEqual(before);
      expect(get().state).toEqual(storeBefore.me);
      expect(get().partner?.state).toEqual(storeBefore.p2);
    });

    it('senza errori sostituisce i dati di entrambi', async () => {
      const text = await twoPeople(mine, theirs);
      actionsFor('me').setLoadScale(0.7);
      applyPatchFor('p2', ({ state }) => ({ state: { ...state, name: 'Giulietta' } }));
      await flushStore();
      await restoreBackup(parseBackup(text));
      expect(get().state.loadScale).not.toBe(0.7);
      expect(get().partner?.state.name).toBe('Giulia');
      const after = await stored(mine, theirs);
      expect(after.me?.state.loadScale).toBe(get().state.loadScale);
      expect(after.p2?.state.name).toBe('Giulia');
    });
  });

  describe('memoria', () => {
    it('con un errore a metà (scrittura del partner) non cambia nulla', async () => {
      const tables = createMemoryTables();
      const mine = createMemoryPersistence(undefined, 'me', tables);
      const theirs = createMemoryPersistence(undefined, 'p2', tables);
      const text = await twoPeople(mine, theirs);
      actionsFor('me').setLoadScale(0.7);
      applyPatchFor('p2', ({ state }) => ({ state: { ...state, name: 'Giulietta' } }));
      const before = await stored(mine, theirs);
      const storeBefore = { me: get().state, p2: get().partner?.state };

      const set = tables.state.set.bind(tables.state);
      let failed = false;
      vi.spyOn(tables.state, 'set').mockImplementation((key, value) => {
        if (key === 'p2' && !failed) {
          failed = true;
          throw new Error('boom');
        }
        return set(key, value);
      });
      await expect(restoreBackup(parseBackup(text))).rejects.toThrow('boom');
      vi.restoreAllMocks();

      expect(await stored(mine, theirs)).toEqual(before);
      expect(get().state).toEqual(storeBefore.me);
      expect(get().partner?.state).toEqual(storeBefore.p2);
    });
  });
});

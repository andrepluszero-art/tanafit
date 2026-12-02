import 'fake-indexeddb/auto';

import Dexie from 'dexie';
import { expect, it } from 'vitest';

import { resetV1Database } from '../db';

it('deletes the v1 database once and reports it', async () => {
  const old = new Dexie('tanafit');
  old.version(1).stores({ state: 'id' });
  await old.open();
  old.close();

  expect(await resetV1Database()).toBe(true);
  expect(await Dexie.exists('tanafit')).toBe(false);
  expect(await resetV1Database()).toBe(false);
});

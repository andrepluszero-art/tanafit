import { beforeEach, describe, expect, it } from 'vitest';

import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { actions, actionsFor } from '../actions';
import { createBackup, parseBackup, restoreBackup } from '../backup';
import { derivePlan } from '../derived';
import { createMemoryPersistence, createMemoryTables } from '../persistence';
import { BODY_BUILDS, BODY_SHAPES, ProfileSchema } from '../schema';
import { addPartner, applyPatchFor, initStore, useAppStore } from '../store';

const today = '2026-10-14';
const get = () => useAppStore.getState();

beforeEach(async () => {
  const tables = createMemoryTables();
  await initStore({
    persistence: createMemoryPersistence(undefined, 'me', tables),
    partnerPersistence: createMemoryPersistence(undefined, 'p2', tables),
    today,
  });
  useAppStore.setState(createIntermediateSnapshot(today));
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
  useAppStore.setState(({ state }) => ({
    state: state.partner ? { ...state, partner: { ...state.partner, pairDays: [0, 2] } } : state,
  }));
});

describe('avatar look in the state', () => {
  it('is optional: a profile without shape and build is valid', () => {
    const profile = get().state.profile;
    expect(profile.shape).toBeUndefined();
    expect(profile.build).toBeUndefined();
    expect(ProfileSchema.safeParse(profile).success).toBe(true);
  });

  it('accepts every shape and build, and rejects anything else', () => {
    const profile = get().state.profile;
    for (const shape of BODY_SHAPES)
      for (const build of BODY_BUILDS)
        expect(ProfileSchema.safeParse({ ...profile, shape, build }).success).toBe(true);
    expect(ProfileSchema.safeParse({ ...profile, shape: 'round' }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ...profile, build: 'huge' }).success).toBe(false);
  });

  it('is saved for the owner and for the partner', () => {
    actions.setProfile({ shape: 'apple', build: 'sturdy' });
    actionsFor('p2').setProfile({ shape: 'pear', build: 'slim' });
    expect(get().state.profile).toMatchObject({ shape: 'apple', build: 'sturdy' });
    expect(get().partner?.state.profile).toMatchObject({ shape: 'pear', build: 'slim' });
  });

  it('is kept by the backup, for the owner and for the partner', async () => {
    actions.setProfile({ shape: 'rectangle', build: 'slim' });
    actionsFor('p2').setProfile({ shape: 'invertedTriangle', build: 'sturdy' });
    const text = JSON.stringify(await createBackup());
    actions.setProfile({ shape: 'apple', build: 'athletic' });
    actionsFor('p2').setProfile({ shape: 'pear', build: 'athletic' });
    await restoreBackup(parseBackup(text));
    expect(get().state.profile).toMatchObject({ shape: 'rectangle', build: 'slim' });
    expect(get().partner?.state.profile).toMatchObject({
      shape: 'invertedTriangle',
      build: 'sturdy',
    });
  });

  it('never changes the plan, the loads or the volume', () => {
    const ownerBefore = JSON.stringify(derivePlan(get().state));
    const partnerBefore = JSON.stringify(derivePlan(get().partner!.state));
    for (const shape of BODY_SHAPES) {
      for (const build of BODY_BUILDS) {
        actions.setProfile({ shape, build });
        actionsFor('p2').setProfile({ shape, build });
        expect(JSON.stringify(derivePlan(get().state)), `${shape} ${build}`).toBe(ownerBefore);
        expect(JSON.stringify(derivePlan(get().partner!.state)), `${shape} ${build}`).toBe(
          partnerBefore,
        );
      }
    }
  });
});

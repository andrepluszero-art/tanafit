import { beforeEach, describe, expect, it } from 'vitest';

import {
  BACKUP_FORMAT,
  BackupError,
  backupFilename,
  createBackup,
  parseBackup,
  restoreBackup,
} from '../backup';
import { addPhoto, usePhotoStore } from '../photos';
import { STATE_VERSION, type WorkoutLog } from '../schema';
import { applyPatch, getPersistence, useAppStore } from '../store';
import { toggleSessionDone } from '../transforms/sessions';
import { logSet } from '../transforms/tracking';

const WORKOUT: WorkoutLog = {
  id: 's:2026-10-21',
  kind: 'strength',
  date: '2026-10-21',
  startedAt: 5,
  minutes: 40,
  sessionId: '2026-10-21',
  rpe: 7,
  kcal: 210,
};
const IMAGE = 'data:image/jpeg;base64,AAAA';

/** Puts some of everything into the store. */
async function fill() {
  applyPatch((s) => ({ state: { ...s.state, setupDone: true, loadScale: 0.9, focus: ['chest'] } }));
  applyPatch((s) => logSet(s, '2026-10-19', 'Goblet_Squat', 0, 6));
  applyPatch((s) => toggleSessionDone(s, '2026-10-21'));
  applyPatch((s) => ({ workouts: [...s.workouts, WORKOUT] }));
  await addPhoto({ date: '2026-10-10', pose: 'front', image: IMAGE });
}

describe('backup files', () => {
  beforeEach(fill);

  it('names the file after the date', () => {
    expect(backupFilename('2026-10-14')).toBe('tanafit-backup-2026-10-14.json');
  });

  it('contains the state, history, set logs and photos', async () => {
    const backup = await createBackup(new Date('2026-10-14T10:00:00Z'));
    expect(backup).toMatchObject({
      app: 'tanafit',
      format: 4,
      exportedAt: '2026-10-14T10:00:00.000Z',
    });
    expect(backup.people).toHaveLength(1);
    const [me] = backup.people;
    expect(me?.personId).toBe('me');
    expect((me?.state as { loadScale: number }).loadScale).toBe(0.9);
    expect(me?.history).toHaveLength(6);
    expect(me?.setLogs).toHaveLength(1);
    expect(me?.setLogs[0]?.sessionId).toBe('2026-10-19');
    const squat = me?.setLogs[0]?.sets.Goblet_Squat ?? [];
    expect(squat[0]).toEqual(expect.any(Number));
    expect(squat.slice(1).every((v) => v === null)).toBe(true);
    expect(me?.photos).toHaveLength(1);
    expect(me?.workouts).toEqual([WORKOUT]);
  });

  it('survives a round trip through JSON and replaces what is on the device', async () => {
    const text = JSON.stringify(await createBackup());
    const before = useAppStore.getState();

    // Change everything, then restore.
    applyPatch((s) => ({
      state: { ...s.state, loadScale: 1.2, done: {} },
      history: [],
      setLogs: {},
      workouts: [],
    }));
    const parsed = parseBackup(text);
    expect(parsed.summary).toEqual({ sessions: 1, measurements: 1, photos: 1 });
    await restoreBackup(parsed);

    const after = useAppStore.getState();
    expect(after.state).toEqual(before.state);
    expect(after.state.focus).toEqual(['chest']);
    expect(after.history).toEqual(before.history);
    expect(after.setLogs).toEqual(before.setLogs);
    expect(after.workouts).toEqual([WORKOUT]);
    expect((await getPersistence().load())?.state.loadScale).toBe(0.9);
    expect(usePhotoStore.getState().photos).toHaveLength(1);
  });

  it('keeps the cool-down minutes of a workout, and still reads one without', async () => {
    const withCool = { ...WORKOUT, minutes: 44, coolDown: 4 };
    applyPatch(() => ({ workouts: [withCool] }));
    await restoreBackup(parseBackup(JSON.stringify(await createBackup())));
    expect(useAppStore.getState().workouts).toEqual([withCool]);

    applyPatch(() => ({ workouts: [WORKOUT] }));
    await restoreBackup(parseBackup(JSON.stringify(await createBackup())));
    expect(useAppStore.getState().workouts).toEqual([WORKOUT]);
  });

  it('keeps every v2 field: test with the pull, safety, levels over time, easier swaps, feedback, voice', async () => {
    applyPatch((s) => ({
      state: {
        ...s.state,
        fitnessTest: {
          date: '2026-10-01',
          push: { variant: 'floor', reps: 20 },
          pull: { variant: 'pullup', reps: 5 },
          chairStand: 20,
          bridge: 15,
          plank: { variant: 'floor', seconds: 60 },
        },
        safety: { flagged: false, date: '2026-10-01' },
        minorAck: '2026-10-01',
        profile: {
          ...s.state.profile,
          levelHistory: [
            { from: '2026-11-02', levels: { push: 3, pull: 2, legs: 2, posterior: 2, core: 2 } },
          ],
        },
        easierSwaps: [
          {
            exerciseId: 'Pushups',
            easierId: 'Knee_Push-Up',
            from: '2026-10-19',
            until: '2026-10-21',
          },
        ],
        endFeedback: { '2026-10-21': 'hard' },
        voice: false,
        social: {
          ...s.state.social,
          displayName: 'Andrea',
          shareMode: 'chat',
          chatLink: 'https://signal.group/#abc',
        },
      },
    }));
    const before = useAppStore.getState().state;
    const text = JSON.stringify(await createBackup());
    applyPatch((s) => ({
      state: { ...s.state, fitnessTest: null, easierSwaps: [], endFeedback: {} },
    }));
    await restoreBackup(parseBackup(text));
    expect(useAppStore.getState().state).toEqual(before);
  });

  it.each([
    ['text that is not JSON', 'hello'],
    ['JSON of another shape', '{"some":"thing"}'],
    [
      'a backup with a broken state',
      JSON.stringify({
        app: 'tanafit',
        format: 3,
        personId: 'me',
        exportedAt: 'x',
        state: { version: 4 },
        history: [],
        setLogs: [],
        photos: [],
      }),
    ],
    [
      'a backup with a broken history row',
      JSON.stringify({
        app: 'tanafit',
        format: 3,
        personId: 'me',
        exportedAt: 'x',
        state: {},
        history: [{ sets: 'three' }],
        setLogs: [],
        photos: [],
      }),
    ],
  ])('rejects %s', (_label, text) => {
    expect(() => parseBackup(text)).toThrow(BackupError);
    try {
      parseBackup(text);
    } catch (error) {
      expect((error as BackupError).reason).toBe('invalid');
    }
  });

  it('rejects old formats and other apps without touching the data', async () => {
    const backup = await createBackup();
    const before = useAppStore.getState().state;
    expect(() => parseBackup(JSON.stringify({ ...backup, app: 'homebody' }))).toThrow(
      expect.objectContaining({ reason: 'invalid' }),
    );
    for (const format of [1, 2]) {
      expect(() => parseBackup(JSON.stringify({ ...backup, format }))).toThrow(
        expect.objectContaining({ reason: 'oldVersion' }),
      );
    }
    const [me] = backup.people;
    const oldState = {
      ...backup,
      people: [{ ...me, state: { ...(me?.state as object), version: 3 } }],
    };
    expect(() => parseBackup(JSON.stringify(oldState))).toThrow(
      expect.objectContaining({ reason: 'oldVersion' }),
    );
    expect(useAppStore.getState().state).toBe(before);
  });

  it('recognises backups made by a newer version', async () => {
    const backup = await createBackup();
    const newerFile = JSON.stringify({ ...backup, format: BACKUP_FORMAT + 1 });
    const [me] = backup.people;
    const newerState = JSON.stringify({
      ...backup,
      people: [{ ...me, state: { ...(me?.state as object), version: STATE_VERSION + 1 } }],
    });
    for (const text of [newerFile, newerState]) {
      expect(() => parseBackup(text)).toThrow(expect.objectContaining({ reason: 'tooNew' }));
    }
  });
});

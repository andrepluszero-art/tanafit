import { describe, expect, it } from 'vitest';

import type { LoadedSession } from '@/engine';
import { addDays, levelsAt } from '@/engine';
import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { derivePlan } from '../../derived';
import {
  completedSets,
  firstMissed,
  isBlockOver,
  isFinished,
  isMissed,
  nextSession,
  sessionProgress,
} from '../../selectors';
import type { Snapshot } from '../../types';
import {
  moveSessionToToday,
  recordSession,
  skipSession,
  startNextBlock,
  toggleSessionDone,
  unskipSession,
} from '../sessions';

// Wednesday; the sample plan starts on Monday 2026-10-19.
const today = '2026-10-14';
const base = createIntermediateSnapshot(today);
const sessions = derivePlan(base.state).plan.sessions;
const first = sessions[0]!;

function apply(snapshot: Snapshot, patch: Partial<Snapshot>): Snapshot {
  return { ...snapshot, ...patch };
}

describe('levels after finished sessions', () => {
  const zeros = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 } as const;
  const level0 = {
    ...base,
    state: { ...base.state, profile: { ...base.state.profile, levels: zeros } },
  };
  const withWall = derivePlan(level0.state).plan.sessions.filter((s) =>
    s.items.some((i) => i.exerciseId === 'Wall_Push-Up'),
  );

  // The wall push-ups really logged, at the range minimum or more.
  const tick = (snapshot: Snapshot, id: string): Snapshot => {
    const item = withWall
      .find((s) => s.id === id)!
      .items.find((i) => i.exerciseId === 'Wall_Push-Up')!;
    return {
      ...snapshot,
      setLogs: { ...snapshot.setLogs, [id]: { 'Wall_Push-Up': Array(item.sets).fill(8) } },
    };
  };
  const done = (snapshot: Snapshot, id: string) => {
    const ticked = tick(snapshot, id);
    return apply(ticked, toggleSessionDone(ticked, id));
  };

  it('raises the zone only after two sessions in a row with its hardest exercise', () => {
    const one = done(level0, withWall[0]!.id);
    expect(one.state.profile.levels.push).toBe(0);
    const two = done(one, withWall[1]!.id);
    expect(levelsAt(two.state.profile, '9999-12-31').push).toBe(1);
    expect(levelsAt(two.state.profile, '9999-12-31').legs).toBe(0);
    expect(two.state.profile.levels.push).toBe(0); // the starting levels never change
  });

  it('applies the new level from the next session only: done sessions stay frozen', () => {
    const one = done(level0, withWall[0]!.id);
    const before = derivePlan(one.state).plan.sessions;
    const two = done(one, withWall[1]!.id);
    const after = derivePlan(two.state).plan.sessions;
    const doneIds = [withWall[0]!.id, withWall[1]!.id];
    for (const id of doneIds)
      expect(after.find((s) => s.id === id)).toEqual(before.find((s) => s.id === id));
    const entry = two.state.profile.levelHistory?.[0];
    expect(entry?.from).toBe(addDays(withWall[1]!.id, 1));
    expect(entry?.levels.push).toBe(1);
    const next = after.find((s) => s.id > withWall[1]!.id && s.items.length > 0)!;
    const ids = after
      .filter((s) => s.id >= next.id)
      .flatMap((s) => s.items.map((i) => i.exerciseId));
    expect(ids).toContain('Knee_Push-Up');
    expect(ids).not.toContain('Wall_Push-Up');
  });
});

describe('levels: sessions saved as they are', () => {
  const zeros = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 } as const;
  const level0 = {
    ...base,
    state: { ...base.state, profile: { ...base.state.profile, levels: zeros } },
  };

  it('does not raise a zone from exercises that have no logged set, even twice', () => {
    const [a, b] = derivePlan(level0.state).plan.sessions.filter((s) =>
      s.items.some((i) => i.exerciseId === 'Wall_Push-Up'),
    ) as [LoadedSession, LoadedSession];
    // Only the first exercise of each session was logged; the rest is saved as it is.
    const logged = (s: LoadedSession) => ({
      [s.id]: { [s.items[0]!.exerciseId]: Array(s.items[0]!.sets).fill(8) },
    });
    let snap: Snapshot = { ...level0, setLogs: { ...logged(a), ...logged(b) } };
    snap = apply(snap, toggleSessionDone(snap, a.id));
    snap = apply(snap, toggleSessionDone(snap, b.id));
    const wall = snap.history.filter((e) => e.exerciseId === 'Wall_Push-Up');
    expect(wall.length).toBeGreaterThan(0);
    expect(wall.every((e) => e.assumed)).toBe(true);
    expect(snap.history.some((e) => e.assumed)).toBe(true);
    expect(snap.state.profile.levelHistory ?? []).toEqual([]);
  });
});

describe('toggleSessionDone', () => {
  it('marks the session as done and records every exercise with all its sets', () => {
    const next = apply(base, toggleSessionDone(base, first.id));

    expect(next.state.done).toEqual({ [first.id]: true });
    expect(next.history.map((e) => [e.exerciseId, e.sets])).toEqual(
      first.items.map((item) => [item.exerciseId, item.sets]),
    );
    expect(next.history[0]).toMatchObject({
      sessionId: first.id,
      date: first.date,
      exerciseId: 'Goblet_Squat',
      weight: 2,
      reps: 6,
      capacity: 19.8,
    });
  });

  it('records the ticked sets where some were ticked', () => {
    const ticked = { ...base, setLogs: { [first.id]: { Goblet_Squat: [10, null, 10, null] } } };
    const next = apply(ticked, toggleSessionDone(ticked, first.id));
    const sets = Object.fromEntries(next.history.map((e) => [e.exerciseId, e.sets]));
    expect(sets.Goblet_Squat).toBe(2);
    expect(sets.Plank).toBe(first.items.find((i) => i.exerciseId === 'Plank')!.sets); // nothing ticked: counted in full
  });

  it('un-skips a session that is marked as done', () => {
    const skipped = { ...base, state: { ...base.state, skipped: { [first.id]: true as const } } };
    expect(apply(skipped, toggleSessionDone(skipped, first.id)).state.skipped).toEqual({});
  });

  it('takes the mark and the recorded results back', () => {
    const other = sessions[1]!;
    let snapshot = apply(base, toggleSessionDone(base, first.id));
    snapshot = apply(snapshot, toggleSessionDone(snapshot, other.id));
    snapshot = apply(snapshot, toggleSessionDone(snapshot, first.id));

    expect(snapshot.state.done).toEqual({ [other.id]: true });
    expect(new Set(snapshot.history.map((e) => e.sessionId))).toEqual(new Set([other.id]));
  });

  it('only flags a session that is no longer in the plan', () => {
    const next = apply(base, toggleSessionDone(base, '2020-01-01'));
    expect(next.state.done).toEqual({ '2020-01-01': true });
    expect(next.history).toEqual([]);
  });
});

describe('recordSession', () => {
  it('replaces the earlier record of the same session', () => {
    const once = recordSession([], first, {});
    const twice = recordSession(once, first, { [first.id]: { Goblet_Squat: [10] } });
    expect(twice).toHaveLength(first.items.length);
    expect(twice.find((e) => e.exerciseId === 'Goblet_Squat')?.sets).toBe(1);
  });
});

describe('startNextBlock', () => {
  const edited: Snapshot = {
    ...base,
    state: {
      ...base.state,
      loadScale: 0.9,
      overrides: { [`Goblet_Squat|${first.id}`]: { weight: 24, reps: 15 } },
      shifts: [{ at: first.id, days: 1 }],
      carried: { Barbell_Squat: 100, Goblet_Squat: 60 },
    },
  };

  it('carries capacities over, clears edits and restarts on the Monday after the plan', () => {
    const next = apply(edited, startNextBlock(edited, today)).state;

    expect(next.block).toBe(2);
    expect(next.loadScale).toBe(1);
    expect(next.overrides).toEqual({});
    expect(next.shifts).toEqual([]);
    // The plan ran 2026-10-19 … 2026-11-13, pushed back one day by the shift.
    expect(next.schedule.start).toBe('2026-11-16');
    expect(next.carried.Barbell_Squat).toBe(100);
    expect(next.carried.Goblet_Squat).toBeCloseTo(24 * (1 + 18 / 30));
    expect(next.carried.Dumbbell_Bench_Press).toBeCloseTo(16.72 * 0.9);
  });

  it('gives a new plan that starts from the carried capacities', () => {
    const next = apply(edited, startNextBlock(edited, today)).state;
    const squat = derivePlan(next).plan.sessions[0]!.items[0]!.prescription;
    expect(squat.capacity).toBeCloseTo(next.carried.Goblet_Squat!);
  });

  it('keeps finished sessions and their history', () => {
    const done = apply(edited, toggleSessionDone(edited, first.id));
    const next = apply(done, startNextBlock(done, today));
    expect(next.state.done).toEqual({ [first.id]: true });
    expect(next.history).toBe(done.history);
  });
});

describe('session selectors', () => {
  const flags = {
    done: { [sessions[0]!.id]: true as const },
    skipped: { [sessions[1]!.id]: true as const },
  };

  it('treats done and skipped sessions as finished', () => {
    expect(isFinished(flags, sessions[0]!.id)).toBe(true);
    expect(isFinished(flags, sessions[1]!.id)).toBe(true);
    expect(isFinished(flags, sessions[2]!.id)).toBe(false);
  });

  it('calls a session missed once its date has passed unfinished', () => {
    const third = sessions[2]!; // Friday 2026-10-23
    expect(isMissed(third, flags, '2026-10-23')).toBe(false);
    expect(isMissed(third, flags, '2026-10-24')).toBe(true);
    expect(isMissed(sessions[0]!, flags, '2026-10-24')).toBe(false);
    expect(firstMissed(sessions, flags, '2026-10-30')?.id).toBe(third.id);
    expect(firstMissed(sessions, flags, '2026-10-20')).toBeUndefined();
  });

  it('finds the next session that is still to be done', () => {
    expect(nextSession(sessions, flags, today)?.id).toBe(sessions[2]!.id);
    expect(nextSession(sessions, { done: {}, skipped: {} }, '2026-10-21')?.id).toBe(
      sessions[1]!.id,
    );
    expect(nextSession(sessions, flags, '2027-01-01')).toBeUndefined();
  });

  it('counts ticked sets, never more than planned', () => {
    const squat = first.items[0]!;
    const logs = {
      [first.id]: { Goblet_Squat: [10, 10, 10, 10, 10, 10], Plank: [null, 10] },
    };
    expect(completedSets(logs, first.id, squat)).toBe(squat.sets);
    expect(completedSets({}, first.id, squat)).toBe(0);
    expect(sessionProgress(first, logs)).toEqual({
      done: squat.sets + 1,
      total: first.items.reduce((sum, i) => sum + i.sets, 0),
    });
  });

  it('knows when the block is over', () => {
    const none = { done: {}, skipped: {} };
    const all = {
      done: Object.fromEntries(sessions.map((s) => [s.id, true as const])),
      skipped: {},
    };
    expect(isBlockOver(sessions, none, today)).toBe(false);
    expect(isBlockOver(sessions, all, today)).toBe(true);
    expect(isBlockOver(sessions, none, '2026-11-14')).toBe(true);
    expect(isBlockOver([], none, today)).toBe(false);
  });
});

describe('missed sessions', () => {
  it('moves a missed session to today and shifts everything after it', () => {
    // The first session was planned for Monday 2026-10-19; today is Thursday.
    const moved = apply(base, moveSessionToToday(base, first.id, '2026-10-22'));
    expect(moved.state.shifts).toEqual([{ at: first.id, days: 3 }]);

    const plan = derivePlan(moved.state).plan.sessions;
    expect(plan.map((s) => s.id)).toEqual(sessions.map((s) => s.id));
    expect(plan.slice(0, 3).map((s) => s.date)).toEqual(['2026-10-22', '2026-10-24', '2026-10-26']);
  });

  it('adds up when a later session is moved again', () => {
    let snapshot = apply(base, moveSessionToToday(base, first.id, '2026-10-22'));
    const second = derivePlan(snapshot.state).plan.sessions[1]!; // now on 2026-10-24
    snapshot = apply(snapshot, moveSessionToToday(snapshot, second.id, '2026-10-25'));
    const plan = derivePlan(snapshot.state).plan.sessions;
    expect(plan.slice(0, 3).map((s) => s.date)).toEqual(['2026-10-22', '2026-10-25', '2026-10-27']);
  });

  it('does nothing for a session that is not in the past or not in the plan', () => {
    expect(moveSessionToToday(base, first.id, first.date)).toEqual({});
    expect(moveSessionToToday(base, first.id, '2026-10-01')).toEqual({});
    expect(moveSessionToToday(base, '2020-01-01', '2026-10-22')).toEqual({});
  });

  it('skips and restores a session', () => {
    const skipped = apply(base, skipSession(base, first.id));
    expect(skipped.state.skipped).toEqual({ [first.id]: true });
    expect(isMissed(first, skipped.state, '2026-10-30')).toBe(false);
    expect(apply(skipped, unskipSession(skipped, first.id)).state.skipped).toEqual({});
  });
});

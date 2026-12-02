import { describe, expect, it } from 'vitest';

import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { derivePlan } from '../../derived';
import type { Snapshot } from '../../types';
import { logSet, setEndFeedback } from '../tracking';

const base = createIntermediateSnapshot('2026-10-14');
const first = derivePlan(base.state).plan.sessions[0]!;
const id = first.id;
const item = first.items.find((i) => i.exerciseId === 'Goblet_Squat')!;
const planned = (item.prescription as { reps: number }).reps;
const key = `Goblet_Squat|${id}`;

const apply = (s: Snapshot, patch: Partial<Snapshot>): Snapshot => ({ ...s, ...patch });
const entry = (s: Snapshot) =>
  s.history.find((e) => e.sessionId === id && e.exerciseId === 'Goblet_Squat');
const log = (s: Snapshot, index: number, done: number | null) =>
  apply(s, logSet(s, id, 'Goblet_Squat', index, done));

describe('logSet', () => {
  it('stores the reps done and derives the override from the last set', () => {
    let s = log(base, 0, planned);
    s = log(s, 1, planned - 3);
    expect(s.setLogs[id]?.Goblet_Squat).toEqual([planned, planned - 3, null]);
    expect(s.state.overrides[key]).toEqual({ reps: planned - 3 });
  });

  it('accepts 0 reps as a failed set', () => {
    const s = log(base, 0, 0);
    expect(s.setLogs[id]?.Goblet_Squat?.[0]).toBe(0);
    expect(s.state.overrides[key]).toEqual({ reps: 1, rating: 'fail' });
  });

  it('keeps the counter between 0 and min(60, 2 x planned)', () => {
    expect(log(base, 0, -4).setLogs[id]?.Goblet_Squat?.[0]).toBe(0);
    expect(log(base, 0, 500).setLogs[id]?.Goblet_Squat?.[0]).toBe(Math.min(60, 2 * planned));
  });

  it('recomputes history and override when the last set is corrected', () => {
    let s = base;
    for (let i = 0; i < item.sets; i++) s = log(s, i, planned - 3);
    expect(s.state.overrides[key]).toEqual({ reps: planned - 3 });
    const before = entry(s)!;

    s = log(s, item.sets - 1, planned);
    expect(s.state.overrides[key]).toBeUndefined();
    const after = entry(s)!;
    expect(after.reps).toBe(planned);
    expect(after.reps).not.toBe(before.reps);

    s = log(s, item.sets - 1, null);
    expect(entry(s)?.sets).toBe(item.sets - 1);
  });

  it('ignores sets that do not exist', () => {
    expect(logSet(base, id, 'Goblet_Squat', 9, 5)).toEqual({});
    expect(logSet(base, id, 'Goblet_Squat', -1, 5)).toEqual({});
  });
});

describe('setEndFeedback', () => {
  it('stores and clears the feedback of a session', () => {
    const s = apply(base, setEndFeedback(base, id, 'hard'));
    expect(s.state.endFeedback[id]).toBe('hard');
    expect(apply(s, setEndFeedback(s, id, null)).state.endFeedback).toEqual({});
  });
});

describe('end feedback reaches the plan', () => {
  it('lightens the next session of the plan after "hard"', () => {
    const [a, b] = derivePlan(base.state).plan.sessions as [typeof first, typeof first];
    const done = { ...base.state, done: { [a.id]: true as const } };
    const hard = apply(
      { ...base, state: done },
      setEndFeedback({ ...base, state: done }, a.id, 'hard'),
    );
    const next = derivePlan(hard.state).plan.sessions[1]!;
    expect(next.items.map((i) => i.sets)).toEqual(b.items.map((i) => Math.max(1, i.sets - 1)));
  });
});

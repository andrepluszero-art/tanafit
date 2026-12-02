import { describe, expect, it } from 'vitest';

import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { derivePlan } from '../../derived';
import type { Snapshot } from '../../types';
import { toggleSet } from '../tracking';

const base = createIntermediateSnapshot('2026-10-14');
const first = derivePlan(base.state).plan.sessions[0]!;
const id = first.id;
/** Planned reps of the first exercise: what ticking a set stores. */
const squatReps = (first.items[0]!.prescription as { reps: number }).reps;

function apply(snapshot: Snapshot, patch: Partial<Snapshot>): Snapshot {
  return { ...snapshot, ...patch };
}

/** Ticks every set of the given exercises, in order. */
function tickAll(snapshot: Snapshot, exerciseIds: string[]): Snapshot {
  let next = snapshot;
  for (const exerciseId of exerciseIds) {
    const item = first.items.find((i) => i.exerciseId === exerciseId)!;
    for (let set = 0; set < item.sets; set++)
      next = apply(next, toggleSet(next, id, exerciseId, set));
  }
  return next;
}

describe('toggleSet', () => {
  it('ticks a set without recording anything yet', () => {
    const next = apply(base, toggleSet(base, id, 'Goblet_Squat', 0));
    expect(next.setLogs[id]).toEqual({ Goblet_Squat: [squatReps, null, null] });
    expect(next.history).toEqual([]);
    expect(next.state.done).toEqual({});
  });

  it('records the exercise when its last set is ticked', () => {
    const next = tickAll(base, ['Goblet_Squat']);
    expect(next.history).toHaveLength(1);
    expect(next.history[0]).toMatchObject({
      exerciseId: 'Goblet_Squat',
      sets: 3,
      weight: 2,
      reps: 6,
    });
    expect(next.state.done).toEqual({});
  });

  it('marks the session as done and records all of it with the last set', () => {
    const skipped = { ...base, state: { ...base.state, skipped: { [id]: true as const } } };
    const next = tickAll(
      skipped,
      first.items.map((i) => i.exerciseId),
    );
    expect(next.state.done).toEqual({ [id]: true });
    expect(next.state.skipped).toEqual({});
    expect(next.history.map((e) => [e.exerciseId, e.sets])).toEqual(
      first.items.map((i) => [i.exerciseId, i.sets]),
    );
  });

  it('corrects the record when a set of a recorded exercise is unticked', () => {
    let next = tickAll(base, ['Goblet_Squat']);
    next = apply(next, toggleSet(next, id, 'Goblet_Squat', 2));
    expect(next.setLogs[id]?.Goblet_Squat).toEqual([squatReps, squatReps, null]);
    expect(next.history[0]?.sets).toBe(2);

    next = apply(next, toggleSet(next, id, 'Goblet_Squat', 0));
    next = apply(next, toggleSet(next, id, 'Goblet_Squat', 1));
    expect(next.history).toEqual([]);
  });

  it('leaves the history alone when an unrecorded exercise is unticked', () => {
    let next = apply(base, toggleSet(base, id, 'Goblet_Squat', 0));
    next = apply(next, toggleSet(next, id, 'Goblet_Squat', 0));
    expect(next.setLogs[id]?.Goblet_Squat).toEqual([null, null, null]);
    expect(next.history).toBe(base.history);
  });

  it('ignores sets and sessions that do not exist', () => {
    expect(toggleSet(base, id, 'Goblet_Squat', 3)).toEqual({});
    expect(toggleSet(base, id, 'Goblet_Squat', -1)).toEqual({});
    expect(toggleSet(base, id, 'Barbell_Squat', 0)).toEqual({});
    expect(toggleSet(base, '2020-01-01', 'Goblet_Squat', 0)).toEqual({});
  });
});

import { describe, expect, it } from 'vitest';

import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { derivePlan } from '../../derived';
import type { Snapshot } from '../../types';
import { logSet } from '../tracking';

const base = createIntermediateSnapshot('2026-10-14');
const first = derivePlan(base.state).plan.sessions[0]!;
const id = first.id;
/** Planned reps of the first exercise: what a set done as planned stores. */
/** Sets planned for the first exercise: derived, the plan may add sets. */
const squatSets = first.items[0]!.sets;
const squatReps = (first.items[0]!.prescription as { reps: number }).reps;

/** Ticks a set as planned (its reps or seconds) or takes it back. */
function toggleSet(
  snapshot: Snapshot,
  sessionId: string,
  exerciseId: string,
  index: number,
): Partial<Snapshot> {
  const item = first.items.find((i) => i.exerciseId === exerciseId);
  const p = item?.prescription;
  const ticked = snapshot.setLogs[sessionId]?.[exerciseId]?.[index] != null;
  const planned = p ? (p.type === 'timed' ? p.seconds : p.reps) : 0;
  return logSet(snapshot, sessionId, exerciseId, index, ticked ? null : planned);
}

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

describe('logSet: ticking sets as planned', () => {
  it('ticks a set without recording anything yet', () => {
    const next = apply(base, toggleSet(base, id, 'Goblet_Squat', 0));
    expect(next.setLogs[id]).toEqual({
      Goblet_Squat: [squatReps, ...Array<null>(squatSets - 1).fill(null)],
    });
    expect(next.history).toEqual([]);
    expect(next.state.done).toEqual({});
  });

  it('records the exercise when its last set is ticked', () => {
    const next = tickAll(base, ['Goblet_Squat']);
    expect(next.history).toHaveLength(1);
    expect(next.history[0]).toMatchObject({
      exerciseId: 'Goblet_Squat',
      sets: squatSets,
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
    expect(next.setLogs[id]?.Goblet_Squat?.[2]).toBeNull();
    expect(next.history[0]?.sets).toBe(squatSets - 1);

    for (let set = 0; set < squatSets; set++) {
      if (next.setLogs[id]?.Goblet_Squat?.[set] != null)
        next = apply(next, toggleSet(next, id, 'Goblet_Squat', set));
    }
    expect(next.history).toEqual([]);
  });

  it('leaves the history alone when an unrecorded exercise is unticked', () => {
    let next = apply(base, toggleSet(base, id, 'Goblet_Squat', 0));
    next = apply(next, toggleSet(next, id, 'Goblet_Squat', 0));
    expect(next.setLogs[id]?.Goblet_Squat).toEqual(Array<null>(squatSets).fill(null));
    expect(next.history).toBe(base.history);
  });

  it('ignores sets and sessions that do not exist', () => {
    expect(toggleSet(base, id, 'Goblet_Squat', squatSets)).toEqual({});
    expect(toggleSet(base, id, 'Goblet_Squat', -1)).toEqual({});
    expect(toggleSet(base, id, 'Barbell_Squat', 0)).toEqual({});
    expect(toggleSet(base, '2020-01-01', 'Goblet_Squat', 0)).toEqual({});
  });
});

import { describe, expect, it } from 'vitest';

import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { derivePlan } from '../../derived';
import type { Snapshot } from '../../types';
import {
  editPrescription,
  excludeExercise,
  restoreCalculation,
  restoreExercise,
  swapExercise,
  swapToEasier,
  undoEasierSwap,
} from '../exercises';
import { toggleSessionDone } from '../sessions';
import { logSet } from '../tracking';

const base = createIntermediateSnapshot('2026-10-14');
const first = derivePlan(base.state).plan.sessions[0]!;

function apply(snapshot: Snapshot, patch: Partial<Snapshot>): Snapshot {
  return { ...snapshot, ...patch };
}

const firstItems = (snapshot: Snapshot) =>
  derivePlan(snapshot.state).plan.sessions[0]!.items.map((item) => item.exerciseId);

describe('swaps and exclusions', () => {
  it('puts the chosen exercise into the slot and returns to the automatic pick', () => {
    const swapped = apply(base, swapExercise(base, 'FA|0', 'Dumbbell_Squat'));
    expect(swapped.state.swaps).toEqual({ 'FA|0': 'Dumbbell_Squat' });
    expect(firstItems(swapped)[0]).toBe('Dumbbell_Squat');

    const back = apply(swapped, swapExercise(swapped, 'FA|0', null));
    expect(back.state.swaps).toEqual({});
    expect(firstItems(back)[0]).toBe('Goblet_Squat');
  });

  it('excludes an exercise from the plan and restores it', () => {
    const excluded = apply(base, excludeExercise(base, 'Goblet_Squat'));
    expect(firstItems(excluded)).not.toContain('Goblet_Squat');

    const restored = apply(excluded, restoreExercise(excluded, 'Goblet_Squat'));
    expect(restored.state.excluded).toEqual({});
    expect(firstItems(restored)[0]).toBe('Goblet_Squat');
  });
});

describe('edits', () => {
  it('stores the edit under the exercise and session', () => {
    const edited = apply(
      base,
      editPrescription(base, 'Goblet_Squat', first.id, { weight: 20, reps: 10 }),
    );
    expect(edited.state.overrides).toEqual({
      [`Goblet_Squat|${first.id}`]: { weight: 20, reps: 10 },
    });
    expect(derivePlan(edited.state).plan.sessions[0]!.items[0]!.prescription).toMatchObject({
      weight: 20,
      reps: 10,
      edited: true,
    });
  });

  it('keeps a rating that was given before the edit', () => {
    const rated: Snapshot = {
      ...base,
      state: { ...base.state, overrides: { [`Plank|${first.id}`]: { rating: 'hard' } } },
    };
    const edited = apply(rated, editPrescription(rated, 'Plank', first.id, { reps: 60 }));
    expect(edited.state.overrides[`Plank|${first.id}`]).toEqual({ rating: 'hard', reps: 60 });
  });

  it('removes the edit and the rating when the calculation is restored', () => {
    const edited = apply(
      base,
      editPrescription(base, 'Goblet_Squat', first.id, { weight: 20, reps: 10 }),
    );
    const restored = apply(edited, restoreCalculation(edited, 'Goblet_Squat', first.id));
    expect(restored.state.overrides).toEqual({});
  });

  it('rewrites the recorded result when a finished session is edited', () => {
    const done = apply(base, toggleSessionDone(base, first.id));
    const edited = apply(
      done,
      editPrescription(done, 'Goblet_Squat', first.id, { weight: 20, reps: 10 }),
    );

    const squat = edited.history.find((e) => e.exerciseId === 'Goblet_Squat');
    // 28.67 would be an increase on the 19.8 baseline: it waits for the "2 per 2" rule.
    expect(squat).toMatchObject({
      weight: 20,
      reps: 10,
      sets: first.items.find((i) => i.exerciseId === 'Goblet_Squat')!.sets,
      capacity: 19.8,
    });
    expect(edited.history).toHaveLength(done.history.length);
    expect(edited.history.filter((e) => e.exerciseId !== 'Goblet_Squat')).toEqual(
      done.history.filter((e) => e.exerciseId !== 'Goblet_Squat'),
    );

    const restored = apply(edited, restoreCalculation(edited, 'Goblet_Squat', first.id));
    expect(restored.history.find((e) => e.exerciseId === 'Goblet_Squat')).toMatchObject({
      weight: 2,
      reps: 6,
    });
  });

  it('leaves the history alone when nothing was recorded for the exercise', () => {
    const edited = apply(
      base,
      editPrescription(base, 'Goblet_Squat', first.id, { weight: 20, reps: 10 }),
    );
    expect(edited.history).toBe(base.history);
  });
});

describe('easier variant after 0 reps (dated swap)', () => {
  const sessions = derivePlan(base.state).plan.sessions;
  const squatSessions = sessions.filter((s) =>
    s.items.some((i) => i.exerciseId === 'Goblet_Squat'),
  );
  const [a, b, c] = squatSessions as [typeof first, typeof first, typeof first];
  const idsOf = (snapshot: Snapshot, id: string) =>
    derivePlan(snapshot.state)
      .plan.sessions.find((s) => s.id === id)!
      .items.map((i) => i.exerciseId);

  it('applies from the session on and leaves the past sessions as recorded', () => {
    expect(squatSessions.length).toBeGreaterThanOrEqual(3);
    const failed = apply(base, logSet(base, b.id, 'Goblet_Squat', 0, 0));
    const s = apply(failed, swapToEasier(failed, b.id, 'Goblet_Squat', 'Bodyweight_Squat'));
    expect(s.state.easierSwaps).toEqual([
      { exerciseId: 'Goblet_Squat', easierId: 'Bodyweight_Squat', from: b.id },
    ]);
    expect(idsOf(s, a.id)).toContain('Goblet_Squat');
    expect(idsOf(s, a.id)).not.toContain('Bodyweight_Squat');
    expect(idsOf(s, b.id)).toContain('Bodyweight_Squat');
    expect(idsOf(s, b.id)).not.toContain('Goblet_Squat');
    expect(idsOf(s, c.id)).toContain('Bodyweight_Squat');
    // The session before is exactly what it was without the swap.
    expect(derivePlan(s.state).plan.sessions.find((x) => x.id === a.id)).toEqual(
      derivePlan(base.state).plan.sessions.find((x) => x.id === a.id),
    );
    // The 0 counts for nothing: no set, no edit, no history for the original.
    expect(s.setLogs[b.id]?.Goblet_Squat).toBeUndefined();
    expect(s.state.overrides[`Goblet_Squat|${b.id}`]).toBeUndefined();
    expect(s.history.some((e) => e.exerciseId === 'Goblet_Squat')).toBe(false);
  });

  it('can be undone from the current session on: the past stays, the original keeps its estimate', () => {
    let s = apply(base, swapToEasier(base, a.id, 'Goblet_Squat', 'Bodyweight_Squat'));
    s = apply(s, undoEasierSwap(s, c.id, 'Goblet_Squat'));
    const previous = sessions[sessions.findIndex((x) => x.id === c.id) - 1]!;
    expect(s.state.easierSwaps).toEqual([
      {
        exerciseId: 'Goblet_Squat',
        easierId: 'Bodyweight_Squat',
        from: a.id,
        until: previous.id,
        undone: true,
      },
    ]);
    expect(idsOf(s, b.id)).toContain('Bodyweight_Squat');
    expect(idsOf(s, c.id)).toContain('Goblet_Squat');
    expect(idsOf(s, c.id)).not.toContain('Bodyweight_Squat');
    // No "restored" notice and the same prescription as if the swap had never happened.
    const plan = derivePlan(s.state).plan;
    expect(plan.sessions.flatMap((x) => x.notices ?? []).some((n) => n.kind === 'restored')).toBe(
      false,
    );
    const squat = (snap: Snapshot) =>
      derivePlan(snap.state)
        .plan.sessions.find((x) => x.id === c.id)!
        .items.find((i) => i.exerciseId === 'Goblet_Squat')!.prescription;
    expect(squat(s)).toEqual(squat(base));
  });

  it('undone in the very session it was chosen in: no swap is left and the easier logs go', () => {
    let s = apply(base, swapToEasier(base, b.id, 'Goblet_Squat', 'Bodyweight_Squat'));
    s = apply(s, logSet(s, b.id, 'Bodyweight_Squat', 0, 5));
    s = apply(s, undoEasierSwap(s, b.id, 'Goblet_Squat'));
    expect(s.state.easierSwaps).toEqual([]);
    expect(idsOf(s, b.id)).toContain('Goblet_Squat');
    expect(s.setLogs[b.id]?.Bodyweight_Squat).toBeUndefined();
  });

  it('refuses to undo from a session when a done session from it on used the swap', () => {
    let s = apply(base, swapToEasier(base, a.id, 'Goblet_Squat', 'Bodyweight_Squat'));
    s = apply(s, logSet(s, a.id, 'Bodyweight_Squat', 0, 5));
    s = apply(s, logSet(s, b.id, 'Bodyweight_Squat', 0, 5));
    s = apply(s, toggleSessionDone(s, a.id));
    s = apply(s, toggleSessionDone(s, b.id));
    // Both are done: undoing from either would erase what was logged and orphan the other.
    expect(undoEasierSwap(s, a.id, 'Goblet_Squat')).toEqual({});
    expect(undoEasierSwap(s, b.id, 'Goblet_Squat')).toEqual({});
    // A session after the last done one can still take it back.
    expect(undoEasierSwap(s, c.id, 'Goblet_Squat').state?.easierSwaps?.[0]?.undone).toBe(true);
  });

  it('does nothing when there is no open swap for the exercise', () => {
    expect(undoEasierSwap(base, b.id, 'Goblet_Squat')).toEqual({});
  });

  it('ends when the easier variant reached range.max in all sets for 2 sessions in a row', () => {
    let s = apply(base, swapToEasier(base, a.id, 'Goblet_Squat', 'Bodyweight_Squat'));
    const doSession = (id: string, value: (max: number) => number) => {
      for (const item of derivePlan(s.state).plan.sessions.find((x) => x.id === id)!.items)
        for (let i = 0; i < item.sets; i++)
          s = apply(s, logSet(s, id, item.exerciseId, i, value(item.reps.max)));
    };
    doSession(a.id, (max) => max);
    expect(s.state.easierSwaps?.[0]?.until).toBeUndefined(); // one session is not enough
    doSession(b.id, (max) => max);
    expect(s.state.easierSwaps?.[0]?.until).toBe(b.id);
    expect(idsOf(s, c.id)).toContain('Goblet_Squat');
    expect(idsOf(s, c.id)).not.toContain('Bodyweight_Squat');
    expect(idsOf(s, b.id)).toContain('Bodyweight_Squat'); // the past stays as it was
    const back = derivePlan(s.state).plan.sessions.find((x) => x.id === c.id)!;
    expect(back.notices).toContainEqual({
      kind: 'restored',
      exerciseId: 'Goblet_Squat',
      replacedBy: 'Bodyweight_Squat',
    });
    const squat = back.items.find((i) => i.exerciseId === 'Goblet_Squat')!;
    expect(squat.prescription).toMatchObject({ reps: squat.reps.min });
  });

  it('does not end when one set stayed under the maximum', () => {
    let s = apply(base, swapToEasier(base, a.id, 'Goblet_Squat', 'Bodyweight_Squat'));
    for (const id of [a.id, b.id])
      for (const item of derivePlan(s.state).plan.sessions.find((x) => x.id === id)!.items)
        for (let i = 0; i < item.sets; i++)
          s = apply(
            s,
            logSet(s, id, item.exerciseId, i, i === 0 ? item.reps.max - 1 : item.reps.max),
          );
    expect(s.state.easierSwaps?.[0]?.until).toBeUndefined();
  });

  it('needs 3 sessions in a row for 14-17 year olds', () => {
    const teen: Snapshot = {
      ...base,
      state: { ...base.state, profile: { ...base.state.profile, age: 16 } },
    };
    let s = apply(teen, swapToEasier(teen, a.id, 'Goblet_Squat', 'Bodyweight_Squat'));
    for (const id of [a.id, b.id, c.id]) {
      for (const item of derivePlan(s.state).plan.sessions.find((x) => x.id === id)!.items)
        for (let i = 0; i < item.sets; i++)
          s = apply(s, logSet(s, id, item.exerciseId, i, item.reps.max));
      expect(s.state.easierSwaps?.[0]?.until).toBe(id === c.id ? c.id : undefined);
    }
  });
});

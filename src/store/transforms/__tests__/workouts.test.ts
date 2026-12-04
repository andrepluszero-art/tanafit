import { describe, expect, it } from 'vitest';

import { estimateKcal, intensityFromRpe, MET } from '@/engine';
import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { derivePlan } from '../../derived';
import type { Snapshot } from '../../types';
import { logSet } from '../tracking';
import {
  addCoolDown,
  cancelWorkout,
  discardWorkout,
  FEEDBACK_RPE,
  finishWorkout,
  logCardio,
  rateStrengthWorkout,
  startWorkout,
} from '../workouts';

const today = '2026-10-14';
const base = createIntermediateSnapshot(today); // 80 kg
const first = derivePlan(base.state).plan.sessions[0]!;
const t0 = new Date(2026, 9, 14, 12, 0).getTime();
const MIN = 60_000;

function apply(snapshot: Snapshot, patch: Partial<Snapshot>): Snapshot {
  return { ...snapshot, ...patch };
}

const started = () =>
  apply(base, startWorkout(base, { kind: 'strength', sessionId: first.id }, t0));

describe('startWorkout', () => {
  it('stores the start time and what is being done', () => {
    expect(started().state.active).toEqual({
      kind: 'strength',
      sessionId: first.id,
      startedAt: t0,
    });
    const cardio = startWorkout(base, { kind: 'cardio', activity: 'bike' }, t0);
    expect(cardio.state?.active).toEqual({ kind: 'cardio', activity: 'bike', startedAt: t0 });
  });
});

describe('finishWorkout', () => {
  it('derives minutes from the start time and estimates kcal from the effort', () => {
    const next = apply(started(), finishWorkout(started(), { now: t0 + 45 * MIN, rpe: 8 }));
    expect(next.state.active).toBeNull();
    expect(next.workouts).toEqual([
      {
        id: `s:${first.id}`,
        kind: 'strength',
        date: today,
        startedAt: t0,
        minutes: 45,
        sessionId: first.id,
        rpe: 8,
        kcal: estimateKcal(MET.strength[intensityFromRpe(8)], 80, 45),
      },
    ]);
  });

  it('marks the strength session done once and records its history', () => {
    const next = apply(started(), finishWorkout(started(), { now: t0 + MIN, rpe: null }));
    expect(next.state.done[first.id]).toBe(true);
    expect(next.history.length).toBeGreaterThan(0);

    // Finishing again must not take the done mark back.
    const again = apply(next, startWorkout(next, { kind: 'strength', sessionId: first.id }, t0));
    const twice = apply(again, finishWorkout(again, { now: t0 + MIN, rpe: null }));
    expect(twice.state.done[first.id]).toBe(true);
    expect(twice.workouts).toHaveLength(1);
  });

  it('uses the given minutes, at least one minute, and no kcal without a weight', () => {
    expect(
      finishWorkout(started(), { now: t0 + 45 * MIN, rpe: 5, minutes: 30 }).workouts?.[0],
    ).toMatchObject({
      minutes: 30,
    });
    expect(finishWorkout(started(), { now: t0 + 5_000, rpe: 5 }).workouts?.[0]?.minutes).toBe(1);

    const noWeight = apply(started(), { state: { ...started().state, bodyWeights: [] } });
    const w = finishWorkout(noWeight, { now: t0 + 30 * MIN, rpe: 5 }).workouts?.[0];
    expect(w?.kcal).toBeNull();
  });

  it('records a cardio workout with distance and the date it started', () => {
    const s = apply(base, startWorkout(base, { kind: 'cardio', activity: 'bike' }, t0));
    const next = apply(s, finishWorkout(s, { now: t0 + 30 * MIN, rpe: 6, km: 3.5 }));
    expect(next.workouts[0]).toMatchObject({
      id: `c:${t0}`,
      kind: 'cardio',
      activity: 'bike',
      km: 3.5,
      minutes: 30,
      kcal: estimateKcal(MET.cardio.bike.moderate, 80, 30),
    });
    expect(next.state.done).toEqual({});
  });

  it('does nothing without a running workout', () => {
    expect(finishWorkout(base, { now: t0, rpe: null })).toEqual({});
  });
});

describe('cancelWorkout', () => {
  it('drops the running workout without recording anything', () => {
    const next = apply(started(), cancelWorkout(started()));
    expect(next.state.active).toBeNull();
    expect(next.workouts).toEqual([]);
  });
});

describe('logCardio', () => {
  it('adds a workout done earlier, without a timer', () => {
    const next = apply(
      base,
      logCardio(base, { activity: 'run', date: '2026-10-10', minutes: 20, km: 3, rpe: null }),
    );
    expect(next.workouts[0]).toMatchObject({
      kind: 'cardio',
      activity: 'run',
      date: '2026-10-10',
      minutes: 20,
      km: 3,
      rpe: null,
      kcal: estimateKcal(MET.cardio.run.moderate, 80, 20),
    });
    expect(next.workouts[0]?.id).toMatch(/^c:\d+-\w+$/);
  });

  it('keeps two entries logged on the same day', () => {
    const entry = { activity: 'run', date: '2026-10-10', minutes: 20, rpe: null } as const;
    const once = apply(base, logCardio(base, entry));
    const twice = apply(once, logCardio(once, entry));
    expect(twice.workouts).toHaveLength(2);
  });
});

describe('workout label', () => {
  it('is stored when given and left out otherwise', () => {
    const withLabel = apply(
      started(),
      finishWorkout(started(), { now: t0 + 30 * MIN, rpe: null, label: 'Gambe' }),
    );
    expect(withLabel.workouts[0]?.label).toBe('Gambe');
    const without = apply(started(), finishWorkout(started(), { now: t0 + 30 * MIN, rpe: null }));
    expect(without.workouts[0]).not.toHaveProperty('label');
  });
});

describe('rateStrengthWorkout', () => {
  const saved = () => {
    const s = started();
    return apply(s, finishWorkout(s, { now: t0 + 40 * MIN, rpe: null }));
  };

  it('sets RPE 3 / 6 / 9 and recomputes kcal from the answer', () => {
    const s = saved();
    const hard = apply(s, rateStrengthWorkout(s, first.id, 'hard')).workouts[0]!;
    expect(hard.rpe).toBe(FEEDBACK_RPE.hard);
    expect(hard.kcal).toBe(estimateKcal(MET.strength[intensityFromRpe(9)], 80, 40));
    const easy = apply(s, rateStrengthWorkout(s, first.id, 'easy')).workouts[0]!;
    expect(easy.rpe).toBe(3);
    expect(apply(s, rateStrengthWorkout(s, first.id, null)).workouts[0]!.rpe).toBeNull();
  });

  it('does nothing without a saved workout', () => {
    expect(rateStrengthWorkout(base, first.id, 'ok')).toEqual({});
  });
});

describe('addCoolDown', () => {
  const saved = () => {
    const s = started();
    return apply(s, finishWorkout(s, { now: t0 + 40 * MIN, rpe: 6 }));
  };

  it('adds the minutes spent, marks it and recomputes kcal', () => {
    const s = saved();
    const w = apply(s, addCoolDown(s, first.id, 4.4, 6)).workouts[0]!;
    expect(w.minutes).toBe(44);
    expect(w.coolDown).toBe(4);
    expect(w.kcal).toBe(estimateKcal(MET.strength[intensityFromRpe(6)], 80, 44));
  });

  it('adds at least one minute and at most the cap', () => {
    const s = saved();
    expect(apply(s, addCoolDown(s, first.id, 0.1, 6)).workouts[0]!.minutes).toBe(41);
    expect(apply(s, addCoolDown(s, first.id, 30, 6)).workouts[0]!.minutes).toBe(46);
  });

  it('adds only once', () => {
    const s = saved();
    const once = apply(s, addCoolDown(s, first.id, 4, 6));
    expect(addCoolDown(once, first.id, 4, 6)).toEqual({});
  });

  it('does nothing without a saved workout', () => {
    expect(addCoolDown(base, first.id, 4, 6)).toEqual({});
  });
});

describe('discardWorkout', () => {
  const second = derivePlan(base.state).plan.sessions[1]!;

  it('drops the clock and every set, edit and history entry of the session, nothing else', () => {
    let s = started();
    // Two sets of one exercise (an override from the first) and a full exercise (a history entry).
    const squat = first.items[0]!;
    s = apply(s, logSet(s, first.id, squat.exerciseId, 0, 1));
    for (let i = 0; i < squat.sets; i++) s = apply(s, logSet(s, first.id, squat.exerciseId, i, 1));
    const other = second.items[0]!;
    s = apply(s, logSet(s, second.id, other.exerciseId, 0, 1));
    expect(s.setLogs[first.id]).toBeDefined();
    expect(Object.keys(s.state.overrides).some((k) => k.endsWith(first.id))).toBe(true);
    expect(s.history.some((e) => e.sessionId === first.id)).toBe(true);

    const after = apply(s, discardWorkout(s, first.id));
    expect(after.state.active).toBeNull();
    expect(after.setLogs[first.id]).toBeUndefined();
    expect(Object.keys(after.state.overrides).filter((k) => k.endsWith(first.id))).toEqual([]);
    expect(after.history.filter((e) => e.sessionId === first.id)).toEqual([]);
    // Another session is untouched, and no workout is saved.
    expect(after.setLogs[second.id]).toEqual(s.setLogs[second.id]);
    expect(after.state.overrides).toEqual(
      Object.fromEntries(Object.entries(s.state.overrides).filter(([k]) => !k.endsWith(first.id))),
    );
    expect(after.workouts).toEqual(s.workouts);
    expect(after.state.done).toEqual(s.state.done);
  });

  it('leaves nothing for progression: the plan is the same as before the workout', () => {
    let s = started();
    const squat = first.items[0]!;
    for (let i = 0; i < squat.sets; i++) s = apply(s, logSet(s, first.id, squat.exerciseId, i, 0));
    const after = apply(s, discardWorkout(s, first.id));
    expect(derivePlan(after.state).plan.sessions).toEqual(derivePlan(base.state).plan.sessions);
  });

  it('also takes back the easier-variant swap made in that session', () => {
    const s = apply(started(), {
      state: {
        ...started().state,
        easierSwaps: [
          { exerciseId: 'Goblet_Squat', easierId: 'Bodyweight_Squat', from: first.id },
          { exerciseId: 'Pushups', easierId: 'Knee_Push-Up', from: second.id },
        ],
      },
    });
    const after = apply(s, discardWorkout(s, first.id));
    expect(after.state.easierSwaps).toEqual([
      { exerciseId: 'Pushups', easierId: 'Knee_Push-Up', from: second.id },
    ]);
  });
});

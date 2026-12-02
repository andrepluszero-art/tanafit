import { describe, expect, it } from 'vitest';

import { estimateKcal, intensityFromRpe, MET } from '@/engine';
import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { derivePlan } from '../../derived';
import type { Snapshot } from '../../types';
import {
  cancelWorkout,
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

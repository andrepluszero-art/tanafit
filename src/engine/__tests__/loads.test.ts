import { describe, expect, it } from 'vitest';

import { chainKey, requireExercise, zoneOf, zoneOfPattern } from '@/data';

import { ageFactor, baselineCapacity, bodyWeightAtStart } from '../baseline';
import {
  computeLoads,
  e1rm,
  nearestBelow,
  nextOccurrence,
  overrideKey,
  pickLoad,
  progressDecision,
  repsAt,
} from '../loads';
import { buildPlan } from '../plan';
import type { EngineInput, LoadedItem, LoadedPlan, Override, Prescription } from '../types';
import loadsGoldenJson from './fixtures/loads.golden.json?raw';
import { ALL_EQUIPMENT, catalog, levelsOf, makeInput, round6, scenarios } from './helpers';

type GoldenLoads = {
  capacity: Record<string, [value: number, week: number, source: string]>;
  sessions: [id: string, items: unknown[]][];
};
const golden = JSON.parse(loadsGoldenJson) as Record<string, GoldenLoads>;

/** Encodes prescriptions in the compact layout of loads.golden.json. */
function encode(loaded: LoadedPlan): GoldenLoads {
  const encodeItem = (item: LoadedItem): unknown[] => {
    const p = item.prescription;
    const value =
      p.type === 'weighted'
        ? [p.weight, p.reps, p.options.length]
        : p.type === 'reps'
          ? p.reps
          : p.seconds;
    const extras: Record<string, unknown> = {};
    if (p.edited) extras.edited = true;
    if (p.type === 'weighted' && p.warmup) extras.warmup = p.warmup.map((s) => [s.weight, s.reps]);
    if (p.note) extras.note = p.note;
    if (p.rating) extras.rating = p.rating;
    const row: unknown[] = [item.exerciseId, round6(p.capacity), value];
    if (Object.keys(extras).length > 0) row.push(extras);
    return row;
  };
  return {
    capacity: Object.fromEntries(
      Object.entries(loaded.capacity).map(([id, c]) => [id, [round6(c.value), c.week, c.source]]),
    ),
    sessions: loaded.sessions.map((s) => [s.id, s.items.map(encodeItem)]),
  };
}

function load(input: EngineInput): LoadedPlan {
  return computeLoads(buildPlan(input, catalog), input, catalog);
}

/** Prescription of an exercise in the n-th session that contains it. */
function rx(loaded: LoadedPlan, exerciseId: string, occurrence = 0): Prescription {
  const items = loaded.sessions.flatMap((s) => s.items.filter((i) => i.exerciseId === exerciseId));
  const item = items[occurrence];
  if (!item) throw new Error(`${exerciseId} #${occurrence} is not in the plan`);
  return item.prescription;
}

/** Prescription of an exercise the first time it appears in a given plan week. */
function rxInWeek(loaded: LoadedPlan, exerciseId: string, week: number): Prescription {
  const item = loaded.sessions
    .filter((s) => s.week === week)
    .flatMap((s) => s.items)
    .find((i) => i.exerciseId === exerciseId);
  if (!item) throw new Error(`${exerciseId} is not planned in week ${week}`);
  return item.prescription;
}

function withOverride(exerciseId: string, sessionId: string, override: Override, patch = {}) {
  return makeInput({ overrides: { [overrideKey(exerciseId, sessionId)]: override }, ...patch });
}

describe('computeLoads: parity with the prototype', () => {
  it('has golden loads for every scenario', () => {
    expect(Object.keys(golden).sort()).toEqual(scenarios.map((s) => s.name).sort());
  });

  it.each(scenarios)('$name', ({ name, input }) => {
    expect(encode(load(input))).toEqual(golden[name]);
  });
});

describe('computeLoads: one chain per session', () => {
  it('does not replace a too heavy press with a member of a chain already in the session', () => {
    const { input } = scenarios.find((s) => s.name.startsWith('heavy advanced man'))!;
    const loaded = load(input);
    for (const s of loaded.sessions) {
      const ids = s.items.map((i) => i.exerciseId);
      const chains = ids.map((id) => chainKey(requireExercise(id), catalog.byId));
      expect(new Set(chains).size, `${s.id}: ${ids.join(', ')}`).toBe(chains.length);
      expect(ids.includes('Pushups') && ids.includes('Knee_Push-Up'), s.id).toBe(false);
    }
  });
});

describe('e1rm', () => {
  it('is the Epley formula with reps in reserve counted as reps', () => {
    expect(e1rm(20, 10, 2)).toBeCloseTo(28);
    expect(e1rm(100, 0, 0)).toBe(100);
    expect(e1rm(60, 5, 0)).toBeCloseTo(70);
  });

  it('is inverted by repsAt', () => {
    expect(repsAt(28, 20, 2)).toBe(10);
    expect(repsAt(e1rm(42.5, 7, 3), 42.5, 3)).toBe(7);
  });
});

describe('pickLoad', () => {
  const range = { target: 8, min: 6, max: 10 };
  const dumbbells = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];

  it('picks the weight whose reps are closest to the target', () => {
    // 1RM 30.4 at RIR 3: 22 kg gives 8 reps, 24 kg gives 5.
    expect(pickLoad(30.4, range, 3, dumbbells)).toEqual({ weight: 22, reps: 8 });
  });

  it('prefers the heavier weight when two are equally close', () => {
    // 1RM 40 at RIR 0: 30 kg gives 10 reps and 34 kg gives 5; make 7 and 9 tie instead.
    const choice = pickLoad(40, range, 0, [30.77, 32.43]);
    expect([repsAt(40, 30.77, 0), repsAt(40, 32.43, 0)]).toEqual([9, 7]);
    expect(choice.weight).toBe(32.43);
  });

  it('never picks a weight that would give fewer reps than the range minimum', () => {
    // 24 kg gives exactly the minimum (6): fine.
    expect(pickLoad(30, range, 2, [10, 24])).toEqual({ weight: 24, reps: 6 });
    // 24 kg would give 5 reps: the lighter weight is held at the maximum instead.
    expect(pickLoad(30, range, 3, [8, 24])).toEqual({
      weight: 8,
      reps: 10,
      note: 'notEnoughWeight',
    });
  });

  it('flags when the heaviest weight is too light', () => {
    expect(pickLoad(60, range, 3, dumbbells)).toMatchObject({
      weight: 24,
      note: 'notEnoughWeight',
    });
  });

  it('penalises going under the range more than going over it', () => {
    // 4 reps (2 under) scores 14, 13 reps (3 over) scores 13: the light one wins, held at the maximum.
    const light = 40 / (1 + 13 / 30);
    const heavy = 40 / (1 + 4 / 30);
    expect(pickLoad(40, range, 0, [light, heavy])).toMatchObject({
      weight: light,
      note: 'notEnoughWeight',
    });
  });
});

describe('nearestBelow', () => {
  it('returns the heaviest weight not above the target, or the lightest', () => {
    expect(nearestBelow(11, [2, 10, 12])).toBe(10);
    expect(nearestBelow(12, [2, 10, 12])).toBe(12);
    expect(nearestBelow(1, [2, 10, 12])).toBe(2);
    expect(nearestBelow(5, [])).toBe(0);
  });
});

describe('baseline', () => {
  const squat = requireExercise('Goblet_Squat'); // ratio 0.45, lower body
  const press = requireExercise('Dumbbell_Bench_Press'); // ratio 0.38, upper body
  const pushup = requireExercise('Pushups'); // 22 reps, upper body
  const plank = requireExercise('Plank'); // 75 s

  const input = (profile = {}, bodyWeights = [{ date: '2026-10-11', kg: 80 }]) =>
    makeInput({ profile: { ...makeInput().profile, ...profile }, bodyWeights });

  // Without a test result everyone starts from the beginner formula (strength 0.55, endurance 0.5).
  it('is ratio × body weight × the beginner factor', () => {
    expect(baselineCapacity(squat, input())).toBeCloseTo(0.45 * 80 * 0.55);
    expect(baselineCapacity(pushup, input())).toBe(11);
    expect(baselineCapacity(plank, input())).toBe(37.5);
  });

  it('does not depend on the zone levels', () => {
    const levels = (level: 'beginner' | 'advanced') => input({ levels: levelsOf(level) });
    expect(baselineCapacity(squat, levels('advanced'))).toBe(
      baselineCapacity(squat, levels('beginner')),
    );
    expect(baselineCapacity(pushup, levels('advanced'))).toBe(11);
  });

  it('applies separate sex factors to the upper and lower body', () => {
    const woman = input({ sex: 'female' });
    expect(baselineCapacity(squat, woman)).toBeCloseTo(0.45 * 80 * 0.55 * 0.72);
    expect(baselineCapacity(press, woman)).toBeCloseTo(0.38 * 80 * 0.55 * 0.55);
    expect(baselineCapacity(pushup, woman)).toBeCloseTo(11 * 0.6);
    expect(baselineCapacity(requireExercise('Bodyweight_Squat'), woman)).toBeCloseTo(
      30 * 0.5 * 0.9,
    );
  });

  it('declines with age after 40, down to 70 %', () => {
    expect(ageFactor(25)).toBe(1);
    expect(ageFactor(40)).toBe(1);
    expect(ageFactor(50)).toBeCloseTo(0.92);
    expect(ageFactor(90)).toBe(0.7);
    expect(baselineCapacity(squat, input({ age: 50 }))).toBeCloseTo(0.45 * 80 * 0.55 * 0.92);
  });

  it('never drops below 2 reps or 15 seconds', () => {
    const weak = input({ sex: 'female', age: 90 });
    expect(baselineCapacity(requireExercise('Pullups'), weak)).toBe(2);
    expect(baselineCapacity(requireExercise('Isometric_Neck_Exercise_-_Sides'), weak)).toBe(15);
  });

  it('uses the body weight logged at the plan start', () => {
    const start = makeInput().schedule; // starts 2026-10-12
    const at = (bodyWeights: EngineInput['bodyWeights']) =>
      bodyWeightAtStart({ schedule: start, bodyWeights });

    expect(at([])).toBe(75);
    expect(at([{ date: '2026-10-20', kg: 90 }])).toBe(90);
    expect(
      at([
        { date: '2026-10-20', kg: 90 },
        { date: '2026-09-01', kg: 84 },
        { date: '2026-10-12', kg: 82 },
      ]),
    ).toBe(82);
  });

  it('takes the capacity of bodyweight exercises from the initial test along the chain', () => {
    const test = {
      date: '2026-12-02',
      push: { variant: 'floor', reps: 15 },
      chairStand: null,
      bridge: null,
      plank: null,
    } as const;
    const tested = input();
    const withTest = { ...tested, fitnessTest: test };
    expect(baselineCapacity(pushup, withTest)).toBe(15);
    expect(baselineCapacity(requireExercise('Knee_Push-Up'), withTest)).toBeCloseTo(22.5);
    // Not in the push chain of the test, or no result for the zone: the v1 formula.
    expect(baselineCapacity(plank, withTest)).toBe(baselineCapacity(plank, tested));
  });
});

describe('computeLoads: progression', () => {
  it('starts every exercise from its baseline', () => {
    const loaded = load(makeInput());
    expect(rx(loaded, 'Goblet_Squat').capacity).toBeCloseTo(19.8);
    expect(loaded.capacity.Goblet_Squat).toEqual({ value: 19.8, week: 0, source: 'auto' });
  });

  it('prescribes fewer reps in reserve as the block advances', () => {
    const loaded = load(makeInput({ equipment: {} }));
    const pushups = [0, 1, 2].map((week) => rxInWeek(loaded, 'Pushups', week));
    // 11 max reps and no growth: 11 − 3, 11 − 2, 11 − 1.
    expect(pushups.map((p) => p.type === 'reps' && p.reps)).toEqual([8, 9, 10]);
  });

  it('lightens the deload week', () => {
    const loaded = load(makeInput());
    const deloadSession = loaded.sessions.find((s) => s.deload && s.template === 'FA')!;
    const squat = deloadSession.items[0]!.prescription;
    const plank = deloadSession.items.find((i) => i.exerciseId === 'Plank')!.prescription;

    // The squat is still on its baseline: lightest weight, range minimum, no warm-up sets.
    expect(squat).toMatchObject({ type: 'weighted', weight: 2, reps: 6 });
    expect(squat.type === 'weighted' && squat.warmup).toBeUndefined();
    // 37.5 × (1 − 4 × 0.08) × 0.85 ≈ 21.7 → rounded to 5 s.
    expect(plank).toMatchObject({ type: 'timed', seconds: 20 });
  });

  it('prescribes deload reps for bodyweight exercises from 80 % of the capacity', () => {
    const loaded = load(makeInput({ equipment: {} }));
    const session = loaded.sessions.find((s) => s.deload)!;
    const item = session.items.find((i) => i.prescription.type === 'reps')!;
    const p = item.prescription;
    expect(p.type === 'reps' && p.reps).toBe(Math.round((p.capacity - 4) * 0.8));
  });

  it('rounds holds to 5 seconds and never goes below 15', () => {
    const loaded = load(makeInput());
    const plank = rx(loaded, 'Plank');
    expect(plank).toMatchObject({ type: 'timed', seconds: 30 }); // 37.5 × (1 − 3 × 0.08) = 28.5
    const weak = load(
      makeInput({
        profile: {
          sex: 'female',
          age: 90,
          heightCm: 160,
          levels: levelsOf('beginner'),
          goal: 'hypertrophy',
        },
      }),
    );
    const hold = weak.sessions.flatMap((s) => s.items).find((i) => i.prescription.type === 'timed');
    expect(hold?.prescription).toMatchObject({ seconds: 15 }); // TIMED_MIN_SECONDS, never below
  });

  it('never prescribes more bodyweight reps than the range maximum (spec v2 6.4)', () => {
    const loaded = load(
      makeInput({ equipment: {}, carried: { Bodyweight_Squat: 60, Pushups: 10 } }),
    );
    const items = loaded.sessions.flatMap((s) => s.items);
    const squat = items.find((i) => i.exerciseId === 'Bodyweight_Squat')!;
    expect(squat.prescription).toMatchObject({ reps: squat.reps.max, note: 'tooEasy' });
    // Not beyond the range: no note.
    expect(rx(loaded, 'Pushups').note).toBeUndefined();
    for (const item of items)
      if (item.prescription.type === 'reps')
        expect(item.prescription.reps).toBeLessThanOrEqual(item.reps.max);
  });

  it('never prescribes reps below the range minimum on the easiest variant of a chain', () => {
    const noEasier = catalog.list.filter(
      (e) => e.type === 'reps' && !catalog.byId.has(e.progression?.easier ?? ''),
    );
    const carried = Object.fromEntries(noEasier.map((e) => [e.id, 2]));
    const items = load(makeInput({ equipment: {}, carried }))
      .sessions.flatMap((s) => s.items)
      .filter((i) => i.prescription.type === 'reps' && i.exerciseId in carried);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(item.prescription).toMatchObject({ reps: item.reps.min });
  });

  it('keeps "easy" from pushing bodyweight reps above the range maximum', () => {
    const carried = Object.fromEntries(
      catalog.list.filter((e) => e.type === 'reps').map((e) => [e.id, 60]),
    );
    const base = makeInput({ equipment: {}, carried });
    const first = load(base).sessions[0]!;
    const after = load({
      ...base,
      done: { [first.id]: true },
      endFeedback: { [first.id]: 'easy' },
    });
    const items = after.sessions[1]!.items.filter((i) => i.prescription.type === 'reps');
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.change?.kind).toBe('plusOneRep');
      expect(item.prescription.type === 'reps' && item.prescription.reps).toBe(item.reps.max);
    }
  });

  it('applies the load scale to calculated weights only', () => {
    const scaled = load(makeInput({ loadScale: 0.8 }));
    expect(rx(scaled, 'Goblet_Squat').capacity).toBeCloseTo(19.8 * 0.8);
    expect(rx(scaled, 'Plank').capacity).toBe(37.5);
    expect(scaled.capacity.Goblet_Squat?.value).toBeCloseTo(19.8); // the running estimate stays unscaled
  });

  it('starts from carried capacities instead of the baseline', () => {
    const loaded = load(makeInput({ carried: { Goblet_Squat: 44.5 } }));
    expect(rx(loaded, 'Goblet_Squat').capacity).toBe(44.5);
    expect(loaded.capacity.Goblet_Squat?.source).toBe('carry');
  });

  it('rejects plans that reference unknown exercises', () => {
    const plan = buildPlan(makeInput(), catalog);
    plan.sessions[0]!.items[0]!.exerciseId = 'Nope';
    expect(() => computeLoads(plan, makeInput(), catalog)).toThrow(/Unknown exercise/);
  });
});

describe('computeLoads: bodyweight variants below the range (spec v2 6.4)', () => {
  const noKit = makeInput({ equipment: {} });
  const ids = (loaded: LoadedPlan) =>
    new Set(loaded.sessions.flatMap((s) => s.items.map((i) => i.exerciseId)));

  it('switches a variant with an easier one to it when the estimate is below range.min', () => {
    const loaded = load({ ...noKit, carried: { Pushups: 2 } });
    expect(ids(loaded)).not.toContain('Pushups');
    expect(ids(loaded)).toContain('Knee_Push-Up');
    const notice = loaded.sessions.flatMap((s) => s.notices ?? []).find((n) => n.kind === 'easier');
    expect(notice).toMatchObject({ exerciseId: 'Pushups', replacedBy: 'Knee_Push-Up' });
  });

  it('goes down the chain until the estimate fits', () => {
    const loaded = load({
      ...noKit,
      equipment: { box: true },
      carried: { Pushups: 2, 'Knee_Push-Up': 2 },
    });
    expect(ids(loaded)).not.toContain('Pushups');
    expect(ids(loaded)).not.toContain('Knee_Push-Up');
    expect(ids(loaded)).toContain('Incline_Push-Up');
  });

  it('does the same for holds', () => {
    const loaded = load({ ...noKit, carried: { Plank: 10 } });
    expect(ids(loaded)).not.toContain('Plank');
    expect(ids(loaded)).toContain('Knee_Plank');
  });

  it('keeps the variant while the estimate reaches the minimum', () => {
    const loaded = load({ ...noKit, carried: { Pushups: 30 } });
    expect(ids(loaded)).toContain('Pushups');
    expect(
      loaded.sessions
        .flatMap((s) => s.notices ?? [])
        .filter((n) => n.kind === 'easier' && n.exerciseId === 'Pushups'),
    ).toEqual([]);
  });

  it('keeps the easiest variant at range.min: nothing easier to go to', () => {
    const loaded = load({ ...noKit, carried: { 'Wall_Push-Up': 1, Chair_Sit_To_Stand: 1 } });
    expect(
      loaded.sessions.flatMap((s) => s.items).filter((i) => i.exerciseId === 'Chair_Sit_To_Stand'),
    ).toSatisfy((items: LoadedItem[]) =>
      items.every((i) => i.prescription.type === 'reps' && i.prescription.reps >= i.reps.min),
    );
  });

  it('links chin-ups into the pull chain: Chin-Up gives way to Inverted_Row', () => {
    const base = makeInput({
      equipment: { bar: true },
      carried: { 'Chin-Up': 1, Inverted_Row: 30 },
    });
    const loaded = load(base);
    expect(ids(loaded)).not.toContain('Chin-Up');
    expect(ids(loaded)).toContain('Inverted_Row');
    expect(loaded.sessions.flatMap((s) => s.notices ?? [])).toContainEqual({
      kind: 'easier',
      exerciseId: 'Chin-Up',
      replacedBy: 'Inverted_Row',
    });
  });
});

describe('computeLoads: la catena misurata nel test ha la precedenza sullo schema', () => {
  const input = makeInput({
    equipment: { bar: true, db: true },
    equipmentConfig: { ...makeInput().equipmentConfig, db: [3, 10] },
    fitnessTest: {
      date: '2026-10-12',
      push: null,
      chairStand: null,
      bridge: null,
      plank: null,
      pull: { variant: 'pullup', reps: 5 },
    },
  });
  const forced = (ids: string[]) => {
    const plan = buildPlan(input, catalog);
    const model = plan.sessions[0]!.items[0]!;
    const sessions = plan.sessions.map((s, n) =>
      n === 0
        ? {
            ...s,
            items: ids.map((id) => ({
              ...model,
              exerciseId: id,
              pattern: requireExercise(id).patterns[0]!,
            })),
          }
        : s,
    );
    return computeLoads({ ...plan, sessions }, input, catalog).sessions[0]!;
  };

  it.each([
    ['prima', ['One-Arm_Dumbbell_Row', 'Pullups']],
    ['dopo', ['Pullups', 'One-Arm_Dumbbell_Row']],
  ])(
    'le trazioni sotto il minimo scendono a Inverted_Row e il rematore con manubrio esce (%s)',
    (_where, ids) => {
      const first = forced(ids);
      expect(first.items.map((i) => i.exerciseId)).toEqual(['Inverted_Row']);
      expect(first.notices).toContainEqual({
        kind: 'displaced',
        exerciseId: 'One-Arm_Dumbbell_Row',
        replacedBy: 'Inverted_Row',
      });
    },
  );
});

describe('computeLoads: lo spostamento non tocca ciò che è già registrato', () => {
  const input = makeInput({
    equipment: { bar: true, db: true },
    equipmentConfig: { ...makeInput().equipmentConfig, db: [3, 10] },
    fitnessTest: {
      date: '2026-10-12',
      push: null,
      chairStand: null,
      bridge: null,
      plank: null,
      pull: { variant: 'pullup', reps: 5 },
    },
  });
  const forced = (ids: string[], overrides: EngineInput['overrides']) => {
    const withOverrides = { ...input, overrides };
    const plan = buildPlan(withOverrides, catalog);
    const model = plan.sessions[0]!.items[0]!;
    const sessions = plan.sessions.map((s, n) =>
      n === 0
        ? {
            ...s,
            items: ids.map((id) => ({
              ...model,
              exerciseId: id,
              pattern: requireExercise(id).patterns[0]!,
            })),
          }
        : s,
    );
    return computeLoads({ ...plan, sessions }, withOverrides, catalog).sessions[0]!;
  };

  it.each([
    ['prima', ['One-Arm_Dumbbell_Row', 'Pullups']],
    ['dopo', ['Pullups', 'One-Arm_Dumbbell_Row']],
  ])('un esercizio con serie registrate non esce (%s) e non nascono doppioni', (_where, ids) => {
    const first = forced(ids, {
      [overrideKey('One-Arm_Dumbbell_Row', buildPlan(input, catalog).sessions[0]!.id)]: {
        reps: 8,
        weight: 10,
      },
    });
    const done = first.items.map((i) => i.exerciseId);
    expect(done).toContain('One-Arm_Dumbbell_Row');
    expect(first.notices?.some((n) => n.kind === 'displaced')).not.toBe(true);
    const chains = done.map((id) => chainKey(requireExercise(id), catalog.byId));
    expect(new Set(chains).size).toBe(chains.length);
    const patterns = done.flatMap((id) => requireExercise(id).patterns);
    expect(new Set(patterns).size).toBe(patterns.length);
  });
});

describe('computeLoads: easier variant chosen after 0 reps', () => {
  const base = makeInput({ equipment: {}, carried: { Pushups: 30, 'Knee_Push-Up': 30 } });
  const withPushups = (input: EngineInput) =>
    load(input).sessions.filter((s) => s.items.some((i) => i.exerciseId === 'Pushups'));
  const [first, second, third] = withPushups(base).map((s) => s.id) as [string, string, string];

  it('applies the easier variant from its session on and leaves the past as it was', () => {
    const swapped = load({
      ...base,
      easierSwaps: [{ exerciseId: 'Pushups', easierId: 'Knee_Push-Up', from: second }],
    });
    const has = (id: string, exerciseId: string) =>
      swapped.sessions.find((s) => s.id === id)!.items.some((i) => i.exerciseId === exerciseId);
    expect(has(first, 'Pushups')).toBe(true);
    expect(has(second, 'Pushups')).toBe(false);
    expect(has(second, 'Knee_Push-Up')).toBe(true);
    expect(has(third, 'Knee_Push-Up')).toBe(true);
    // The session before is exactly the plan without any swap.
    expect(swapped.sessions.find((s) => s.id === first)).toEqual(
      load(base).sessions.find((s) => s.id === first),
    );
  });

  it('brings the original back after "until", at range.min, with a notice once', () => {
    const input: EngineInput = {
      ...base,
      easierSwaps: [
        { exerciseId: 'Pushups', easierId: 'Knee_Push-Up', from: first, until: second },
      ],
    };
    const loaded = load(input);
    const pushups = loaded.sessions.filter((s) => s.items.some((i) => i.exerciseId === 'Pushups'));
    expect(pushups[0]!.id).toBe(third);
    const item = pushups[0]!.items.find((i) => i.exerciseId === 'Pushups')!;
    expect(item.prescription).toMatchObject({ reps: item.reps.min });
    const plain = load(base).sessions.find((s) => s.id === third)!;
    expect(plain.items.find((i) => i.exerciseId === 'Pushups')!.prescription).toMatchObject({
      reps: item.reps.max,
    });
    const notices = loaded.sessions
      .flatMap((s) => s.notices ?? [])
      .filter((n) => n.kind === 'restored');
    expect(notices).toEqual([
      { kind: 'restored', exerciseId: 'Pushups', replacedBy: 'Knee_Push-Up' },
    ]);
    expect(pushups[0]!.notices?.some((n) => n.kind === 'restored')).toBe(true);
  });

  it('an undone swap returns the original from the next session, from its old estimate and without a notice', () => {
    const input: EngineInput = {
      ...base,
      easierSwaps: [
        {
          exerciseId: 'Pushups',
          easierId: 'Knee_Push-Up',
          from: first,
          until: second,
          undone: true,
        },
      ],
    };
    const loaded = load(input);
    const back = loaded.sessions.find((s) => s.id === third)!;
    expect(back.items.find((i) => i.exerciseId === 'Pushups')!.prescription).toEqual(
      load(base)
        .sessions.find((s) => s.id === third)!
        .items.find((i) => i.exerciseId === 'Pushups')!.prescription,
    );
    expect(
      loaded.sessions.flatMap((s) => s.notices ?? []).filter((n) => n.kind === 'restored'),
    ).toEqual([]);
    // The sessions with the easier variant stay as they were.
    expect(
      loaded.sessions
        .find((s) => s.id === second)!
        .items.some((i) => i.exerciseId === 'Knee_Push-Up'),
    ).toBe(true);
  });

  it('keeps the easier variant when it is already in the session', () => {
    const loaded = load({
      ...base,
      easierSwaps: [{ exerciseId: 'Pushups', easierId: 'Pushups', from: first }],
    });
    expect(withPushups({ ...base }).length).toBe(
      loaded.sessions.filter((s) => s.items.some((i) => i.exerciseId === 'Pushups')).length,
    );
  });
});

describe('computeLoads: warm-up sets', () => {
  const carried = { Goblet_Squat: 36 }; // anchored: 24 kg × 10, no longer the lightest weight

  it('adds ramp-up sets to the first heavy compound exercise only', () => {
    const [first, ...rest] = load(makeInput({ carried })).sessions[0]!.items;
    expect(first!.prescription).toMatchObject({
      weight: 24,
      warmup: [
        { weight: 12, reps: 8 },
        { weight: 18, reps: 3 },
      ],
    });
    for (const item of rest) {
      expect(item.prescription.type === 'weighted' && item.prescription.warmup).toBeFalsy();
    }
  });

  it('drops ramp-up sets that would not be lighter than the working weight', () => {
    const input = makeInput({ carried });
    input.equipmentConfig.db = [24];
    const first = load(input).sessions[0]!.items[0]!.prescription;
    expect(first.type === 'weighted' && first.warmup).toEqual([]);
  });

  it('skips isolation exercises that come before the first compound one', () => {
    const swapped = makeInput({ swaps: { 'FA|0': 'Dumbbell_Bicep_Curl' } });
    const pressId = load(swapped).sessions[0]!.items[1]!.exerciseId;
    const input = makeInput({
      swaps: swapped.swaps,
      carried: { [pressId]: 60, Dumbbell_Bicep_Curl: 60 },
    });
    const [curl, press] = load(input).sessions[0]!.items;
    expect(curl!.prescription.type === 'weighted' && curl!.prescription.warmup).toBeUndefined();
    expect(press!.prescription.type === 'weighted' && press!.prescription.warmup).toHaveLength(2);
  });
});

describe('computeLoads: edits and ratings', () => {
  const first = '2026-10-12';
  // Anchored capacities, so an edit below them is accepted at once.
  const anchored = { carried: { Goblet_Squat: 40, Plank: 100, Pushups: 40 } };

  it('re-anchors the estimate to an edited weight and reps', () => {
    const loaded = load(withOverride('Goblet_Squat', first, { weight: 20, reps: 10 }, anchored));
    const edited = rx(loaded, 'Goblet_Squat');
    expect(edited).toMatchObject({ weight: 20, reps: 10, edited: true });
    expect(edited.capacity).toBeCloseTo(e1rm(20, 10, 3));
    expect(edited.note).toBeUndefined();

    // Later sessions follow from the new estimate, with no growth of their own.
    expect(rx(loaded, 'Goblet_Squat', 1).capacity).toBeCloseTo(e1rm(20, 10, 3));
    expect(rx(loaded, 'Goblet_Squat', 1).edited).toBe(false);
    expect(loaded.capacity.Goblet_Squat).toMatchObject({ week: 0, source: 'edit' });
  });

  it('keeps an increase on hold until the "2 per 2" rule says so', () => {
    const loaded = load(withOverride('Goblet_Squat', first, { weight: 20, reps: 10 }));
    expect(rx(loaded, 'Goblet_Squat')).toMatchObject({ weight: 20, reps: 10, edited: true });
    expect(rx(loaded, 'Goblet_Squat').capacity).toBeCloseTo(19.8); // the baseline stays
    expect(loaded.capacity.Goblet_Squat).toMatchObject({ source: 'auto' });
  });

  it('keeps the calculated value for whichever of weight and reps was not edited', () => {
    expect(
      rx(load(withOverride('Goblet_Squat', first, { weight: 20 }, anchored)), 'Goblet_Squat'),
    ).toMatchObject({ weight: 20, reps: 10 });
    expect(
      rx(load(withOverride('Goblet_Squat', first, { reps: 9 }, anchored)), 'Goblet_Squat'),
    ).toMatchObject({ weight: 24, reps: 9 });
  });

  it('does not scale exercises the user has edited', () => {
    const loaded = load(
      withOverride(
        'Goblet_Squat',
        first,
        { weight: 20, reps: 10 },
        { loadScale: 0.5, ...anchored },
      ),
    );
    expect(rx(loaded, 'Goblet_Squat', 1).capacity).toBeCloseTo(e1rm(20, 10, 3));
  });

  it('does not lower or raise the capacity for an "easy" rating alone', () => {
    const loaded = load(withOverride('Goblet_Squat', first, { rating: 'easy' }, anchored));
    expect(rx(loaded, 'Goblet_Squat')).toMatchObject({
      edited: true,
      rating: 'easy',
      capacity: 40,
    });
    expect(loaded.capacity.Goblet_Squat?.value).toBe(40);
  });

  it.each([
    ['hard', -1],
    ['fail', -2],
  ] as const)('treats a "%s" rating as %i reps in reserve relative to plan', (rating, delta) => {
    const loaded = load(withOverride('Goblet_Squat', first, { rating }, anchored));
    const p = rx(loaded, 'Goblet_Squat');
    expect(p).toMatchObject({ weight: 24, reps: 10, edited: true, rating });
    expect(p.capacity).toBeCloseTo(e1rm(24, 10, 3 + delta));
  });

  it('changes nothing for an "as planned" rating without numbers', () => {
    const plain = load(makeInput());
    const rated = load(withOverride('Goblet_Squat', first, { rating: 'ok' }));
    expect(rx(rated, 'Goblet_Squat')).toEqual({ ...rx(plain, 'Goblet_Squat'), rating: 'ok' });
    expect(rated.capacity).toEqual(plain.capacity);
  });

  it('re-anchors bodyweight exercises from the reps that were done', () => {
    const base = { equipment: {}, ...anchored };
    const edited = load(withOverride('Pushups', first, { reps: 25 }, base));
    expect(rx(edited, 'Pushups')).toMatchObject({ reps: 25, capacity: 28, edited: true });

    // "Easy" alone never raises the capacity: that takes the "2 per 2" rule.
    const easy = load(withOverride('Pushups', first, { rating: 'easy' }, base));
    expect(rx(easy, 'Pushups').capacity).toBe(40);

    const failed = load(withOverride('Pushups', first, { reps: 1, rating: 'fail' }, base));
    expect(rx(failed, 'Pushups').capacity).toBe(2);
  });

  it('re-anchors timed exercises from the seconds that were held', () => {
    const edited = load(withOverride('Plank', first, { reps: 70 }, anchored));
    expect(rx(edited, 'Plank')).toMatchObject({ seconds: 70, edited: true });
    expect(rx(edited, 'Plank').capacity).toBeCloseTo(70 / (1 - 3 * 0.08));

    const hard = load(withOverride('Plank', first, { rating: 'hard' }, anchored));
    // 100 × 0.76 = 76 → 75 s, but a hold is prescribed at 60 s at most (the cap of the counter).
    expect(rx(hard, 'Plank').capacity).toBeCloseTo(60 / (1 - 2 * 0.08));
  });

  it('undoes the deload reduction when a deload session is edited', () => {
    const deloadDay = load(makeInput()).sessions.find((s) => s.deload && s.template === 'FA')!.id;

    const squat = load(withOverride('Goblet_Squat', deloadDay, { weight: 20, reps: 10 }, anchored));
    expect(squat.capacity.Goblet_Squat?.value).toBeCloseTo(e1rm(20, 10, 4) / 0.9);

    const plank = load(withOverride('Plank', deloadDay, { reps: 40 }, anchored));
    expect(plank.capacity.Plank?.value).toBeCloseTo(40 / ((1 - 4 * 0.08) * 0.85));

    const pushups = load(
      withOverride(
        'Pushups',
        deloadDay,
        { reps: 12, rating: 'easy' },
        { equipment: {}, ...anchored },
      ),
    );
    expect(pushups.capacity.Pushups?.value).toBeCloseTo(12 / 0.8 + 4 + 2);
  });

  it('ignores an override for an exercise that is not in that session', () => {
    const plain = load(makeInput());
    expect(load(withOverride('Barbell_Squat', first, { weight: 100, reps: 5 })).capacity).toEqual(
      plain.capacity,
    );
  });
});

describe('nextOccurrence', () => {
  const loaded = load(makeInput({ equipment: ALL_EQUIPMENT }));
  const firstSession = loaded.sessions[0]!;
  const exerciseId = firstSession.items[0]!.exerciseId;

  it('finds the next session that contains the exercise', () => {
    const next = nextOccurrence(loaded.sessions, firstSession.id, exerciseId);
    expect(next?.session.id).toBe('2026-10-19');
    expect(next?.item.exerciseId).toBe(exerciseId);
  });

  it('returns nothing after the last occurrence', () => {
    const last = loaded.sessions.at(-1)!;
    expect(nextOccurrence(loaded.sessions, last.id, last.items[0]!.exerciseId)).toBeUndefined();
    expect(nextOccurrence(loaded.sessions, firstSession.id, 'Nope')).toBeUndefined();
  });
});

describe('pickLoad: prudent loads', () => {
  const range = { target: 10, min: 8, max: 12 };

  // Caution does not come from picking a light weight here: it comes from the start at the
  // lightest weight while the estimate is still "auto", and from re-anchoring on real data
  // (down always, up only with "2 per 2"). When every weight is too light, the heaviest is held at max.
  it('holds the heaviest weight at the range maximum when every weight is too light', () => {
    // 10 kg would allow more than 20 reps: it is capped, never "10 kg x 17".
    expect(pickLoad(18.5, range, 3, [3, 10])).toEqual({
      weight: 10,
      reps: 12,
      note: 'notEnoughWeight',
    });
    expect(pickLoad(100, range, 0, [10]).reps).toBe(12);
  });

  it('asks for an easier variant when even the lightest weight is below the range', () => {
    expect(pickLoad(12, range, 3, [10, 20])).toEqual({
      weight: 10,
      reps: 3,
      note: 'useEasierVariant',
    });
    expect(pickLoad(10, range, 3, [12, 20])).toEqual({
      weight: 12,
      reps: 1,
      note: 'useEasierVariant',
    });
  });

  it('moves up the fixed dumbbells: reps up to the maximum, then the next weight at the minimum', () => {
    const at = (oneRepMax: number) => pickLoad(oneRepMax, range, 2, [10, 12]);
    expect(at(14)).toEqual({ weight: 10, reps: 10 });
    expect(at(14.67)).toEqual({ weight: 10, reps: 12 });
    expect(at(16)).toEqual({ weight: 12, reps: 8 });
  });
});

describe('progressDecision', () => {
  const beat = { planned: 8, done: 10 };

  it('needs the last set to beat the plan by 2 reps for 2 sessions in a row', () => {
    expect(progressDecision([beat, beat], 2)).toBe('up');
    expect(progressDecision([beat], 2)).toBe('hold');
    expect(progressDecision([beat, { planned: 8, done: 9 }], 2)).toBe('hold');
    expect(progressDecision([{ planned: 8, done: 9 }, beat], 2)).toBe('hold');
  });

  it('needs 3 sessions when asked for 3', () => {
    expect(progressDecision([beat, beat], 3)).toBe('hold');
    expect(progressDecision([beat, beat, beat], 3)).toBe('up');
  });
});

describe('computeLoads: no automatic growth and prudent starts', () => {
  it('keeps the same capacity in week 1 and week 4 without history', () => {
    const loaded = load(makeInput());
    for (const id of ['Goblet_Squat', 'Plank']) {
      expect(rxInWeek(loaded, id, 3).capacity).toBe(rxInWeek(loaded, id, 0).capacity);
    }
  });

  it('starts a weighted exercise with the lightest weight at the range minimum', () => {
    expect(rx(load(makeInput()), 'Goblet_Squat')).toMatchObject({ weight: 2, reps: 6 });
  });

  it('adds the technique reminder to 14-17 year olds on the first appearance only', () => {
    const base = makeInput();
    const loaded = load(makeInput({ profile: { ...base.profile, age: 16 } }));
    expect(rx(loaded, 'Goblet_Squat', 0).note).toBe('techniqueFirst');
    expect(rx(loaded, 'Goblet_Squat', 1).note).toBeUndefined();
    expect(rx(load(makeInput()), 'Goblet_Squat', 0).note).toBeUndefined();
  });

  it('replaces a weighted exercise whose lightest weight is too heavy', () => {
    const input = makeInput();
    input.equipmentConfig.db = [40];
    const plan = buildPlan(input, catalog);
    const loaded = computeLoads(plan, input, catalog);
    let replaced = 0;
    loaded.sessions.forEach((session, s) =>
      session.items.forEach((item) => {
        const original = plan.sessions[s]!.items.find((i) => i.key === item.key)!;
        if (item.exerciseId === original.exerciseId) return;
        // A bodyweight variant that went down its chain is not a replacement for a heavy weight.
        if (catalog.byId.get(original.exerciseId)!.type !== 'weighted') return;
        replaced++;
        const exercise = catalog.byId.get(item.exerciseId)!;
        expect(catalog.byId.get(original.exerciseId)!.type).toBe('weighted');
        expect(zoneOf(exercise)).toBe(zoneOfPattern(original.pattern));
        expect(session.notices).toContainEqual({
          kind: 'replaced',
          exerciseId: original.exerciseId,
          replacedBy: item.exerciseId,
          weight: 40,
        });
      }),
    );
    expect(replaced).toBeGreaterThan(0);
    for (const item of loaded.sessions.flatMap((s) => s.items))
      expect(item.prescription.note).not.toBe('useEasierVariant');
  });

  it('replaces, else drops, a too heavy weighted exercise that has no easier variant', () => {
    // 14-17 years old with a single 14 kg dumbbell: isolation work cannot reach 8 reps.
    const base = makeInput();
    const input = makeInput({
      equipment: { db: true },
      equipmentConfig: { ...base.equipmentConfig, db: [14] },
      profile: { ...base.profile, age: 16, levels: levelsOf('beginner') },
    });
    const loaded = load(input);
    expect(loaded.sessions.flatMap((s) => s.notices ?? []).length).toBeGreaterThan(0);
    for (const session of loaded.sessions) {
      const ids = session.items.map((i) => i.exerciseId);
      for (const n of session.notices ?? []) {
        expect(ids).not.toContain(n.exerciseId);
        expect(n.weight).toBe(14);
        if (n.kind === 'replaced') expect(ids).toContain(n.replacedBy);
        else expect(n.replacedBy).toBeUndefined();
      }
      for (const item of session.items) {
        const p = item.prescription;
        expect(p.note).not.toBe('useEasierVariant');
        if (p.type === 'weighted') expect(p.reps).toBeGreaterThanOrEqual(item.reps.min);
      }
    }
  });

  it('drops the exercise and says so when nothing else fits', () => {
    // A 60 kg dumbbell and no bodyweight exercise left to use instead.
    const base = makeInput();
    const excluded = Object.fromEntries(
      catalog.list.filter((e) => e.type !== 'weighted').map((e) => [e.id, true as const]),
    );
    const loaded = load(
      makeInput({
        equipment: { db: true },
        equipmentConfig: { ...base.equipmentConfig, db: [60] },
        excluded,
      }),
    );
    const notices = loaded.sessions.flatMap((s) => s.notices ?? []);
    expect(notices.length).toBeGreaterThan(0);
    expect(notices.every((n) => n.kind === 'dropped' && n.weight === 60)).toBe(true);
    for (const session of loaded.sessions)
      for (const n of session.notices ?? [])
        expect(session.items.map((i) => i.exerciseId)).not.toContain(n.exerciseId);
  });

  it('gives a session without problems no notices', () => {
    for (const session of load(makeInput()).sessions) expect(session.notices).toBeUndefined();
  });
});

describe('computeLoads: 2 per 2', () => {
  const occurrences = (loaded: LoadedPlan) =>
    loaded.sessions.filter((s) => s.items.some((i) => i.exerciseId === 'Goblet_Squat'));
  const plannedOf = (loaded: LoadedPlan, n: number) => {
    const p = rx(loaded, 'Goblet_Squat', n);
    return p.type === 'weighted' ? p.reps : 0;
  };

  /** Capacity of the squat after beating the plan by 15 reps in the first `count` sessions. */
  function capacityAfter(count: number, patch: Partial<EngineInput>): number {
    const start = makeInput({ carried: { Goblet_Squat: 30 }, ...patch });
    const base = load(start);
    const overrides: EngineInput['overrides'] = {};
    occurrences(base)
      .slice(0, count)
      .forEach((session, n) => {
        overrides[overrideKey('Goblet_Squat', session.id)] = { reps: plannedOf(base, n) + 15 };
      });
    return load({ ...start, overrides }).capacity.Goblet_Squat!.value;
  }

  it('accepts an increase after two sessions in a row, capped at +10 %', () => {
    expect(capacityAfter(1, {})).toBe(30);
    expect(capacityAfter(2, {})).toBeCloseTo(33);
  });

  it('needs three sessions in a row for 14-17 year olds', () => {
    const base = makeInput();
    const teen = { profile: { ...base.profile, age: 16 } };
    expect(capacityAfter(2, teen)).toBe(30);
    expect(capacityAfter(3, teen)).toBeCloseTo(33);
  });

  it('always accepts a lower result', () => {
    const start = makeInput({ carried: { Goblet_Squat: 30 } });
    const session = occurrences(load(start))[0]!;
    const input = {
      ...start,
      overrides: { [overrideKey('Goblet_Squat', session.id)]: { reps: 1 } },
    };
    expect(load(input).capacity.Goblet_Squat!.value).toBeLessThan(30);
  });
});

describe('computeLoads: level-ups', () => {
  const zeros = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 } as const;
  const ones = { push: 1, pull: 1, legs: 1, posterior: 1, core: 1 } as const;
  const base = makeInput({ equipment: {} });
  const leveled = makeInput({
    equipment: {},
    profile: {
      ...base.profile,
      levels: zeros,
      levelHistory: [{ from: '2026-10-19', levels: ones }],
    },
  });
  const flat = makeInput({ equipment: {}, profile: { ...base.profile, levels: zeros } });

  it('keeps the sessions before the level-up as they were and changes the later ones', () => {
    const a = load(leveled).sessions;
    const b = load(flat).sessions;
    expect(a[0]).toEqual(b[0]);
    const later = a
      .filter((s) => s.id >= '2026-10-19')
      .flatMap((s) => s.items.map((i) => i.exerciseId));
    expect(later).toContain('Knee_Push-Up');
    expect(
      a.filter((s) => s.id < '2026-10-19').flatMap((s) => s.items.map((i) => i.exerciseId)),
    ).not.toContain('Knee_Push-Up');
  });

  it('starts an exercise that appears after a level-up at the minimum', () => {
    const loaded = load(leveled);
    const knee = rx(loaded, 'Knee_Push-Up');
    expect(knee.type === 'reps' && knee.reps).toBeLessThanOrEqual(6); // range.min of a compound
    const plain = rx(
      load(makeInput({ equipment: {}, profile: { ...base.profile, levels: ones } })),
      'Knee_Push-Up',
    );
    expect(plain.type === 'reps' && plain.reps).toBeGreaterThan(
      knee.type === 'reps' ? knee.reps : 0,
    );
    const hold = loaded.sessions
      .filter((s) => s.id >= '2026-10-19')
      .flatMap((s) => s.items)
      .find((i) => i.prescription.type === 'timed' && i.exerciseId === 'Plank');
    if (hold)
      expect(hold.prescription.type === 'timed' && hold.prescription.seconds).toBeLessThanOrEqual(
        15,
      );
  });
});

describe('computeLoads: end-of-session feedback and under-target sessions', () => {
  const plain = load(makeInput());
  const [s0, s1, s2] = plain.sessions.map((s) => s.id) as [string, string, string];
  const setsOf = (loaded: LoadedPlan, id: string) =>
    loaded.sessions.find((s) => s.id === id)!.items.map((i) => i.sets);
  const lessOne = (sets: number[]) => sets.map((n) => Math.max(1, n - 1));
  const feedback = (endFeedback: EngineInput['endFeedback'], extra: Partial<EngineInput> = {}) =>
    load(makeInput({ done: { [s0]: true }, endFeedback, ...extra }));
  const repsOf = (p: Prescription) => (p.type === 'timed' ? p.seconds : p.reps);

  it('takes a set off every exercise of the next session after "hard" (minimum 1)', () => {
    const loaded = feedback({ [s0]: 'hard' });
    expect(setsOf(loaded, s0)).toEqual(setsOf(plain, s0));
    expect(setsOf(loaded, s1)).toEqual(lessOne(setsOf(plain, s1)));
    expect(loaded.sessions[1]!.items.every((i) => i.change?.reason === 'hard')).toBe(true);
    // Only the next one: the session after is untouched.
    expect(setsOf(loaded, s2)).toEqual(setsOf(plain, s2));
  });

  it('applies the lightening to the next session DONE, not to a skipped one', () => {
    const loaded = feedback({ [s0]: 'hard' }, { skipped: { [s1]: true } });
    expect(setsOf(loaded, s1)).toEqual(setsOf(plain, s1));
    expect(setsOf(loaded, s2)).toEqual(lessOne(setsOf(plain, s2)));
  });

  it('keeps the lightening after the next session was done and then goes back to normal', () => {
    const loaded = feedback({ [s0]: 'hard' }, { done: { [s0]: true, [s1]: true } });
    expect(setsOf(loaded, s1)).toEqual(lessOne(setsOf(plain, s1)));
    expect(setsOf(loaded, s2)).toEqual(setsOf(plain, s2));
  });

  it('cuts 20 % of the reps or seconds where there is a single set', () => {
    // A personal plan with one set of push-ups and one of plank on each day.
    const items = ['Pushups', 'Plank'].map((exerciseId) => ({
      exerciseId,
      sets: 1,
      repsMin: 8,
      repsMax: 12,
      rest: 60,
    }));
    const base = makeInput({
      equipment: {},
      planMode: 'custom',
      customPlan: [0, 2, 4].map((weekday) => ({ weekday, name: 'Day', items })),
    });
    const before = load(base).sessions[1]!.items;
    expect(before.every((i) => i.sets === 1)).toBe(true);
    const after = load({ ...base, done: { [s0]: true }, endFeedback: { [s0]: 'hard' } })
      .sessions[1]!.items;
    for (const item of after) {
      const was = repsOf(before.find((b) => b.key === item.key)!.prescription);
      expect(item.sets).toBe(1);
      expect(item.change?.kind).toBe('fewerReps');
      expect(repsOf(item.prescription)).toBeLessThan(was);
    }
  });

  it('raises no load in the session of a "hard" or "easy" feedback, nor right after a "hard"', () => {
    // Pushups: beating the plan by 2 in two sessions in a row ("2 per 2") raises the capacity.
    const base = { equipment: {}, carried: { Pushups: 10 } };
    const [a, b] = load(makeInput(base)).sessions.filter((s) =>
      s.items.some((i) => i.exerciseId === 'Pushups'),
    ) as [LoadedPlan['sessions'][number], LoadedPlan['sessions'][number]];
    const plannedIn = (s: typeof a) =>
      repsOf(s.items.find((i) => i.exerciseId === 'Pushups')!.prescription);
    const overrides = {
      [overrideKey('Pushups', a.id)]: { reps: plannedIn(a) + 3 },
      [overrideKey('Pushups', b.id)]: { reps: plannedIn(b) + 3 },
    };
    // Sessions between a and b are skipped, so b is the next one done after a.
    const all = load(makeInput(base)).sessions.map((x) => x.id);
    const between = all.slice(all.indexOf(a.id) + 1, all.indexOf(b.id));
    const skipped = Object.fromEntries(between.map((x) => [x, true as const]));
    const done = { [a.id]: true as const, [b.id]: true as const };
    const run = (endFeedback: EngineInput['endFeedback']) =>
      load(makeInput({ ...base, overrides, done, skipped, endFeedback })).capacity.Pushups!.value;
    const free = run({});
    expect(free).toBeGreaterThan(10);
    expect(run({ [b.id]: 'hard' })).toBeLessThan(free);
    expect(run({ [b.id]: 'easy' })).toBeLessThan(free);
    expect(run({ [a.id]: 'hard' })).toBeLessThan(free);
    expect(run({ [a.id]: 'ok', [b.id]: 'ok' })).toBe(free);
  });

  it('adds one rep (5 s if timed) to bodyweight exercises after "easy", nothing to weights', () => {
    const easy = feedback({ [s0]: 'easy' });
    plain.sessions[1]!.items.forEach((item, i) => {
      const after = easy.sessions[1]!.items[i]!;
      const p = item.prescription;
      const q = after.prescription;
      if (p.type === 'reps' && q.type === 'reps') expect(q.reps).toBe(p.reps + 1);
      else if (p.type === 'timed' && q.type === 'timed') expect(q.seconds).toBe(p.seconds + 5);
      else expect(q).toEqual(p);
      expect(after.sets).toBe(item.sets);
    });
  });

  it('"ok" changes nothing', () => {
    expect(feedback({ [s0]: 'ok' }).sessions).toEqual(plain.sessions);
  });

  it('takes a set off after 2 sessions in a row under 80 % in half of the exercises', () => {
    // Half of the plan in every exercise of the first two sessions.
    const overrides = Object.fromEntries(
      [0, 1].flatMap((n) =>
        plain.sessions[n]!.items.map((i) => [
          overrideKey(i.exerciseId, plain.sessions[n]!.id),
          { reps: Math.max(1, Math.floor(repsOf(i.prescription) / 2)) },
        ]),
      ),
    );
    const noDone = load(makeInput({ overrides }));
    const loaded = load(makeInput({ overrides, done: { [s0]: true, [s1]: true } }));
    expect(setsOf(loaded, s2)).toEqual(lessOne(setsOf(noDone, s2)));
    expect(loaded.sessions[2]!.items.every((i) => i.change?.reason === 'underTarget')).toBe(true);
    // Not done: nothing counts.
    expect(noDone.sessions[2]!.items.every((i) => !i.change)).toBe(true);
  });
});

describe('computeLoads: review fixes', () => {
  it('keeps the effect of "hard" for the next session when one in between was missed', () => {
    const plain = load(makeInput());
    const [s0, s1, s2] = plain.sessions.map((s) => s.id) as [string, string, string];
    const setsOf = (loaded: LoadedPlan, id: string) =>
      loaded.sessions.find((s) => s.id === id)!.items.map((i) => i.sets);
    const lessOne = (sets: number[]) => sets.map((n) => Math.max(1, n - 1));
    // Monday done "hard", Wednesday missed (not done, not skipped), today is Friday.
    const friday = load(
      makeInput({ done: { [s0]: true }, endFeedback: { [s0]: 'hard' }, today: s2 }),
    );
    expect(setsOf(friday, s1)).toEqual(setsOf(plain, s1));
    expect(setsOf(friday, s2)).toEqual(lessOne(setsOf(plain, s2)));
    // Wednesday is today: it is the next session and takes the effect.
    const wednesday = load(
      makeInput({ done: { [s0]: true }, endFeedback: { [s0]: 'hard' }, today: s1 }),
    );
    expect(setsOf(wednesday, s1)).toEqual(lessOne(setsOf(plain, s1)));
    expect(setsOf(wednesday, s2)).toEqual(setsOf(plain, s2));
  });

  it('never prescribes a hold longer than the 60 s of the counter', () => {
    const items = [{ exerciseId: 'Plank', sets: 2, repsMin: 8, repsMax: 12, rest: 60 }];
    const base = makeInput({
      equipment: {},
      planMode: 'custom',
      customPlan: [0, 2, 4].map((weekday) => ({ weekday, name: 'Day', items })),
      carried: { Plank: 300 },
    });
    const seconds = (input: EngineInput) =>
      load(input).sessions.flatMap((s) =>
        s.items.map((i) => (i.prescription.type === 'timed' ? i.prescription.seconds : 0)),
      );
    expect(Math.max(...seconds(base))).toBe(60);
    const easy = load({
      ...base,
      done: { '2026-10-12': true },
      endFeedback: { '2026-10-12': 'easy' },
    });
    for (const s of easy.sessions)
      for (const i of s.items)
        if (i.prescription.type === 'timed') expect(i.prescription.seconds).toBeLessThanOrEqual(60);
  });

  it('replaces a too heavy exercise by the levels in force for the session', () => {
    const heavy = (profile: EngineInput['profile']) => {
      // Only intermediate bodyweight exercises are left to replace the heavy ones.
      const excluded = Object.fromEntries(
        catalog.list
          .filter((e) => e.type !== 'weighted' && e.level === 'beginner')
          .map((e) => [e.id, true as const]),
      );
      const input = makeInput({
        profile: { ...profile, age: 16 },
        equipment: { db: true },
        excluded,
      });
      input.equipmentConfig.db = [14];
      return load(input)
        .sessions.flatMap((s) => s.notices ?? [])
        .map((n) => n.replacedBy ?? n.kind);
    };
    const base = makeInput().profile;
    const threes = levelsOf('advanced');
    const viaHistory = heavy({
      ...base,
      levels: levelsOf('beginner'),
      levelHistory: [{ from: '2026-01-01', levels: threes }],
    });
    expect(viaHistory.length).toBeGreaterThan(0);
    expect(viaHistory).toEqual(heavy({ ...base, levels: threes }));
  });
});

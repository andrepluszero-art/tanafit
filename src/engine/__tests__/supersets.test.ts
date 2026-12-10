import { describe, expect, it } from 'vitest';

import { requireExercise, zoneOf } from '@/data';

import { SUPERSET_EXTRA_VOLUME, TIMING } from '../constants';
import { buildPlan, itemSide, repRange, restSeconds, sessionSeconds, setSeconds } from '../plan';
import {
  alternatingSeconds,
  loadsSpine,
  pairBlocks,
  restAfterSet,
  restBeforeMate,
  restLeft,
  returnWait,
  staysStraight,
} from '../supersets';
import type { EngineInput, PlanItem, TemplatePlan } from '../types';
import { andreaInput, catalog, levelsOf, makeInput, scenarios } from './helpers';

/** The pairs of a list of items: the items sharing a `group`. */
function pairsOf(items: readonly { group?: string }[]) {
  const groups = new Map<string, number[]>();
  items.forEach((item, i) => {
    if (item.group) groups.set(item.group, [...(groups.get(item.group) ?? []), i]);
  });
  return [...groups.values()];
}

const inputs: [string, EngineInput][] = [
  ...scenarios.map(({ name, input }): [string, EngineInput] => [name, input]),
  ['reference (3 days, dumbbells 3-10 kg, bar)', andreaInput([])],
  ['teen', makeInput({ profile: { ...makeInput().profile, age: 15 } })],
  ['child', makeInput({ profile: { ...makeInput().profile, age: 12 } })],
  ['level 0', makeInput({ profile: { ...makeInput().profile, levels: levelsOf('beginner') } })],
  [
    'strength',
    makeInput({
      profile: { ...makeInput().profile, goal: 'strength' },
      equipment: { db: true, bench: true, bb: true, rack: true, bar: true },
    }),
  ],
];

const templatesOf = (input: EngineInput): [string, TemplatePlan][] =>
  Object.entries<TemplatePlan | undefined>(buildPlan(input, catalog).templates).flatMap(
    ([id, t]) => (t ? [[id, t] as [string, TemplatePlan]] : []),
  );

describe('alternating sets in the plan', () => {
  it('pairs exist in the reference plan', () => {
    const plan = buildPlan(andreaInput([]), catalog);
    const groups = Object.values(plan.templates).map((t) => pairsOf(t.items).length);
    expect(groups.every((n) => n >= 2)).toBe(true);
  });

  it.each(inputs)('%s: no pair shares a muscle, the two are next to each other', (_, input) => {
    for (const [, template] of templatesOf(input)) {
      for (const [first, second, ...more] of pairsOf(template.items)) {
        expect(more).toEqual([]);
        const a = template.items[first!] as PlanItem;
        const b = template.items[second!] as PlanItem;
        expect(second).toBe(first! + 1);
        expect(a.group).toBe(a.key);
        const [x, y] = [requireExercise(a.exerciseId), requireExercise(b.exerciseId)];
        expect(x.primary.filter((m) => y.primary.includes(m))).toEqual([]);
        expect(x.primary.filter((m) => y.secondary.includes(m))).toEqual([]);
        expect(y.primary.filter((m) => x.secondary.includes(m))).toEqual([]);
      }
    }
  });

  it.each(inputs)('%s: no core exercise before or next to a spine-loading lift', (_, input) => {
    for (const [, template] of templatesOf(input)) {
      const items = template.items.map((item) => requireExercise(item.exerciseId));
      const lastSpine = items.findLastIndex(loadsSpine);
      items.forEach((e, i) => {
        if (zoneOf(e) === 'core') expect(i).toBeGreaterThan(lastSpine);
      });
      for (const pair of pairsOf(template.items)) {
        const [x, y] = pair.map((i) => items[i]!);
        const cores = [x, y].filter((e) => zoneOf(e!) === 'core');
        if (cores.length) expect([x, y].some((e) => loadsSpine(e!))).toBe(false);
      }
    }
  });

  it('a core hold never pairs with squats, hinges, swings or standing presses', () => {
    const core = requireExercise('Plank');
    for (const id of [
      'Barbell_Squat',
      'Goblet_Squat',
      'Barbell_Deadlift',
      'Romanian_Deadlift',
      'One-Arm_Kettlebell_Swings',
      'Standing_Dumbbell_Press',
    ]) {
      expect(pairBlocks([requireExercise(id), core], 'hypertrophy')).toEqual([[0], [1]]);
    }
    expect(pairBlocks([requireExercise('Seated_Dumbbell_Press'), core], 'hypertrophy')).toEqual([
      [0, 1],
    ]);
  });

  it('a core exercise pairs only when no spine-loading lift comes after it', () => {
    const [squat, bench, row, plank] = [
      'Goblet_Squat',
      'Dumbbell_Bench_Press',
      'One-Arm_Dumbbell_Row',
      'Plank',
    ].map(requireExercise);
    // The plank would be moved before the squat: it stays alone.
    expect(pairBlocks([row!, plank!, squat!], 'hypertrophy')).toContainEqual([1]);
    expect(pairBlocks([squat!, bench!, row!, plank!], 'hypertrophy')).toContainEqual([2, 3]);
  });

  it('a strength plan keeps the heavy weighted compounds straight', () => {
    const input = inputs.find(([name]) => name === 'strength')![1];
    let heavy = 0;
    for (const [, template] of templatesOf(input))
      for (const item of template.items) {
        const e = requireExercise(item.exerciseId);
        if (e.type === 'weighted' && e.compound) {
          heavy++;
          expect(item.group).toBeUndefined();
        }
      }
    expect(heavy).toBeGreaterThan(0);
  });

  it('the other goals alternate heavy compounds too', () => {
    const e = requireExercise('Goblet_Squat');
    expect(staysStraight(e, 'strength')).toBe(true);
    expect(staysStraight(e, 'hypertrophy')).toBe(false);
  });

  it('a custom plan stays in the order the user chose', () => {
    const input = makeInput({
      planMode: 'custom',
      customPlan: [
        {
          weekday: 0,
          name: 'A',
          items: [
            { exerciseId: 'Goblet_Squat', sets: 3, repsMin: 8, repsMax: 12, rest: 90 },
            { exerciseId: 'Dumbbell_Bench_Press', sets: 3, repsMin: 8, repsMax: 12, rest: 90 },
          ],
        },
      ],
    });
    for (const [, template] of templatesOf(input))
      expect(template.items.every((i) => i.group === undefined)).toBe(true);
  });

  it.each(inputs)('%s: stays inside the time and the set limits of before', (_, input) => {
    for (const [, template] of templatesOf(input)) {
      expect(template.minutes).toBeLessThanOrEqual(input.schedule.minutes + 1);
      for (const item of template.items) {
        const level = input.profile.levels[zoneOf(requireExercise(item.exerciseId))];
        expect(item.sets).toBeGreaterThanOrEqual(level === 0 ? 1 : 2);
        expect(item.sets).toBeLessThanOrEqual(level <= 1 ? 2 : 4);
      }
    }
  });

  it('the saved time shortens the session: sets are those of the straight model', () => {
    expect(SUPERSET_EXTRA_VOLUME).toBe(false);
    // Reference config: the same sets in every session as in the straight model (the 45 minutes
    // are all training, warm-up and cool-down are outside them).
    const reference = buildPlan(andreaInput([]), catalog);
    expect(
      Object.values(reference.templates).map((t) => t?.items.reduce((n, i) => n + i.sets, 0)),
    ).toEqual([19, 18, 17]);
    for (const [name, input] of inputs)
      for (const [id, template] of templatesOf(input)) {
        const exercises = template.items.map((i) => requireExercise(i.exerciseId));
        const sets = template.items.map((i) => i.sets);
        const args = [
          exercises,
          sets,
          input.profile.goal,
          input.profile.age !== null && input.profile.age < 18,
        ] as const;
        const straight = sessionSeconds(...args, undefined, true) / 60;
        const alternating = sessionSeconds(...args) / 60;
        // The fit to the time budget was made with the sets in a row; alternating only saves time.
        expect(alternating, `${name} ${id}`).toBeLessThanOrEqual(straight);
        expect(Math.round(alternating)).toBe(template.minutes);
        if (pairsOf(template.items).length > 0) expect(alternating).toBeLessThan(straight);
      }
  });

  it('under 14 nothing weighted, in pairs or not', () => {
    const input = inputs.find(([name]) => name === 'child')![1];
    for (const [, template] of templatesOf(input))
      for (const item of template.items)
        expect(requireExercise(item.exerciseId).type).not.toBe('weighted');
  });

  it('every muscle rests at least the planned rest in every pair', () => {
    for (const [, input] of inputs)
      for (const [, template] of templatesOf(input))
        for (const [first, second] of pairsOf(template.items)) {
          const side = (i: number) => {
            const item = template.items[i] as PlanItem;
            const e = requireExercise(item.exerciseId);
            return {
              sets: item.sets,
              setSeconds: setSeconds(e, repRange(e, input.profile.goal).target),
              rest: restSeconds(e, input.profile.goal),
            };
          };
          const [a, b] = [side(first!), side(second!)];
          const wait = returnWait(a, b);
          expect(restAfterSet(0, a, b, true)).toBe(TIMING.supersetSwitch);
          expect(restAfterSet(1, a, b, true)).toBe(wait);
          // First exercise: switch, second set, wait. Second: wait, first set, switch.
          expect(TIMING.supersetSwitch + b.setSeconds + wait).toBeGreaterThanOrEqual(a.rest);
          expect(wait + a.setSeconds + TIMING.supersetSwitch).toBeGreaterThanOrEqual(b.rest);
        }
  });
});

describe('pairBlocks', () => {
  const ex = (id: string) => requireExercise(id);

  it('pairs push with pull and leaves the leftover alone', () => {
    const list = [ex('Dumbbell_Floor_Press'), ex('One-Arm_Dumbbell_Row'), ex('Plank')];
    const blocks = pairBlocks(list, 'hypertrophy');
    expect(blocks[0]).toEqual([0, 1]);
    expect(blocks.flat().sort()).toEqual([0, 1, 2]);
  });

  it('does not pair two exercises of the same muscle', () => {
    const list = [ex('Dumbbell_Floor_Press'), ex('Arnold_Dumbbell_Press')];
    expect(pairBlocks(list, 'hypertrophy')).toEqual([[0], [1]]);
  });

  it('is empty for an empty session', () => {
    expect(pairBlocks([], 'hypertrophy')).toEqual([]);
  });
});

describe('alternatingSeconds', () => {
  const a = { sets: 3, setSeconds: 40, rest: 90 };
  const b = { sets: 3, setSeconds: 40, rest: 60 };
  const straight = (x: typeof a) => x.sets * x.setSeconds + (x.sets - 1) * x.rest;

  it('is shorter than the same sets in a row', () => {
    expect(alternatingSeconds(a, b)).toBeLessThan(straight(a) + straight(b));
  });

  it('with different sets the one with more goes on with its normal rest', () => {
    const longer = alternatingSeconds({ ...a, sets: 4 }, b);
    expect(longer).toBeGreaterThan(alternatingSeconds(a, b));
  });

  it('nothing to do without sets', () => {
    expect(alternatingSeconds({ ...a, sets: 0 }, b)).toBe(0);
  });

  it('after a set whose mate has no sets left the rest is the normal one', () => {
    expect(restAfterSet(0, a, b, false)).toBe(90);
    expect(restAfterSet(1, a, b, false)).toBe(60);
  });
});

describe('rest measured on the clock', () => {
  it('is the planned rest minus the time since the last set, never negative', () => {
    expect(restLeft(undefined, 5000)).toBe(0);
    expect(restLeft({ at: 0, rest: 105 }, 60_000)).toBe(45);
    expect(restLeft({ at: 0, rest: 105 }, 200_000)).toBe(0);
  });

  it('going to the second exercise of a pair keeps at least the short switch', () => {
    expect(restBeforeMate(0, undefined, 0)).toBe(TIMING.supersetSwitch);
    expect(restBeforeMate(0, { at: 0, rest: 105 }, 20_000)).toBe(85);
    expect(restBeforeMate(1, { at: 0, rest: 105 }, 100_000)).toBe(5);
    expect(restBeforeMate(1, { at: 0, rest: 105 }, 200_000)).toBe(0);
  });

  it('uses the prescribed seconds of a timed exercise for its set length', () => {
    const plank = requireExercise('Plank');
    const rest = { sets: 2, rest: 60, reps: { min: 10, target: 12, max: 15 } };
    const planned = itemSide({ ...rest }, plank).setSeconds;
    const prescribed = itemSide(
      { ...rest, prescription: { type: 'timed', seconds: 20, capacity: 30, edited: false } },
      plank,
    ).setSeconds;
    expect(prescribed).toBe(setSeconds(plank, 12, 20));
    expect(prescribed).not.toBe(planned);
  });
});

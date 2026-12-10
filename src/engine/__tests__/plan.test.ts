import { describe, expect, it } from 'vitest';

import { chainKey, requireExercise, zoneOf, zoneOfPattern } from '@/data';

import { GOALS, TEMPLATES } from '../constants';
import {
  balanceZone,
  buildPlan,
  candidates,
  fillTemplate,
  fitToTime,
  maxSets,
  repRange,
  restSeconds,
  setSeconds,
} from '../plan';
import type { AutoTemplateId as TemplateId, EngineInput, FocusGroup, Goal, Plan } from '../types';
import { weeklyVolume } from '../volume';
import planGoldenJson from './fixtures/plan.golden.json?raw';
import { ALL_EQUIPMENT, andreaInput, catalog, levelsOf, makeInput, scenarios } from './helpers';

type GoldenPlan = {
  split: string[];
  templates: Record<
    string,
    [
      minutes: number,
      items: ([string, string, string, number] | [string, string, string, number, string])[],
    ]
  >;
  sessions: unknown[];
};
const golden = JSON.parse(planGoldenJson) as Record<string, GoldenPlan>;

/** Encodes a plan in the compact layout of plan.golden.json. */
function encode(plan: Plan): GoldenPlan {
  return {
    split: [...plan.split],
    templates: Object.fromEntries(
      Object.entries(plan.templates).map(([id, t]) => [
        id,
        [
          t.minutes,
          t.items.map((i) =>
            i.group
              ? [i.key, i.pattern, i.exerciseId, i.sets, i.group]
              : [i.key, i.pattern, i.exerciseId, i.sets],
          ),
        ],
      ]),
    ),
    sessions: plan.sessions.map((s) => [
      s.id,
      s.date,
      s.shift,
      s.week,
      s.template,
      s.deload ? 1 : 0,
      s.rir,
      s.minutes,
      s.items.map((i) => [i.exerciseId, i.sets, i.reps.target, i.reps.min, i.reps.max, i.rest]),
    ]),
  };
}

describe('buildPlan: weekly pull sets are at least the push sets', () => {
  it.each(scenarios)('$name', ({ input }) => {
    const plan = buildPlan(input, catalog);
    const totals = { push: 0, pull: 0 };
    for (const id of plan.split)
      for (const item of plan.templates[id]?.items ?? []) {
        const zone = balanceZone(requireExercise(item.exerciseId));
        if (zone) totals[zone] += item.sets;
      }
    if (totals.pull >= totals.push) return;
    // Only when the balance is stuck: every push exercise already at its starting sets, and the time
    // budget leaves no room for another pull set (the 20 minute plan, whose pull slot is a pullover).
    expect(input.schedule.minutes).toBeLessThanOrEqual(20);
    for (const id of plan.split)
      for (const item of plan.templates[id]?.items ?? []) {
        const exercise = requireExercise(item.exerciseId);
        if (balanceZone(exercise) === 'push')
          expect(item.sets).toBe(input.profile.levels[zoneOf(exercise)] === 0 ? 1 : 2);
      }
  });

  it('does not count the straight-arm pullover (a chest exercise) as pull', () => {
    const input = makeInput({ equipment: { db: true, bench: true } });
    const plan = buildPlan(input, catalog);
    const ids = plan.split.flatMap((id) => plan.templates[id]?.items ?? []);
    expect(ids.map((i) => i.exerciseId)).toContain('Straight-Arm_Dumbbell_Pullover');
    expect(balanceZone(requireExercise('Straight-Arm_Dumbbell_Pullover'))).toBeUndefined();
    const totals = { push: 0, pull: 0 };
    for (const item of ids) {
      const zone = balanceZone(requireExercise(item.exerciseId));
      if (zone) totals[zone] += item.sets;
    }
    expect(totals.pull).toBeGreaterThanOrEqual(totals.push);
  });

  it('never goes over the sets an exercise may have, nor below those it starts with', () => {
    for (const { input } of scenarios)
      for (const template of Object.values(buildPlan(input, catalog).templates))
        for (const item of template.items) {
          const level = input.profile.levels[zoneOf(requireExercise(item.exerciseId))];
          expect(item.sets).toBeGreaterThanOrEqual(level === 0 ? 1 : 2);
          expect(item.sets).toBeLessThanOrEqual(level <= 1 ? 2 : 4);
        }
  });

  it('does not touch the minutes budget', () => {
    for (const { input } of scenarios)
      for (const template of Object.values(buildPlan(input, catalog).templates))
        expect(template.minutes).toBeLessThanOrEqual(input.schedule.minutes + 1);
  });
});

describe('buildPlan: parity with the prototype', () => {
  it('has a golden plan for every scenario', () => {
    expect(Object.keys(golden).sort()).toEqual(scenarios.map((s) => s.name).sort());
  });

  it.each(scenarios)('$name', ({ name, input }) => {
    expect(encode(buildPlan(input, catalog))).toEqual(golden[name]);
  });
});

describe('buildPlan: splits', () => {
  const splitFor = (days: number[]) =>
    buildPlan(makeInput({ schedule: { ...makeInput().schedule, days } }), catalog).split;

  it.each<[number[], TemplateId[]]>([
    [[0], ['FA']],
    [
      [0, 3],
      ['FA', 'FB'],
    ],
    [
      [0, 2, 4],
      ['FA', 'FB', 'FC'],
    ],
    [
      [0, 1, 3, 4],
      ['UA', 'LA', 'UB', 'LB'],
    ],
    [
      [0, 1, 2, 4, 5],
      ['UA', 'LA', 'FC', 'UB', 'LB'],
    ],
    [
      [0, 1, 2, 3, 4, 5],
      ['PA', 'QA', 'GA', 'PB', 'QB', 'GB'],
    ],
    [
      [0, 1, 2, 3, 4, 5, 6],
      ['PA', 'QA', 'GA', 'PB', 'QB', 'GB', 'FC'],
    ],
  ])('%j training days use %j', (days, expected) => {
    expect(splitFor(days)).toEqual(expected);
  });

  it('rotates the templates through the training days in order', () => {
    const plan = buildPlan(makeInput(), catalog);
    expect(plan.sessions.slice(0, 6).map((s) => s.template)).toEqual([
      'FA',
      'FB',
      'FC',
      'FA',
      'FB',
      'FC',
    ]);
  });

  it('does not depend on the order the days are stored in', () => {
    expect(splitFor([4, 0, 2])).toEqual(['FA', 'FB', 'FC']);
    const plan = buildPlan(
      makeInput({ schedule: { ...makeInput().schedule, days: [4, 0, 2] } }),
      catalog,
    );
    expect(plan.sessions.map((s) => s.id)).toEqual(
      buildPlan(makeInput(), catalog).sessions.map((s) => s.id),
    );
  });

  it('builds no sessions without training days', () => {
    expect(
      buildPlan(makeInput({ schedule: { ...makeInput().schedule, days: [] } }), catalog).sessions,
    ).toEqual([]);
  });
});

describe('buildPlan: calendar and block structure', () => {
  it('schedules one session per training day for the whole plan', () => {
    const plan = buildPlan(makeInput(), catalog);
    expect(plan.sessions).toHaveLength(12);
    expect(plan.sessions.map((s) => s.id).slice(0, 4)).toEqual([
      '2026-10-12',
      '2026-10-14',
      '2026-10-16',
      '2026-10-19',
    ]);
    expect(plan.sessions.at(-1)?.id).toBe('2026-11-06');
  });

  it('counts weeks from the start date, not from Monday', () => {
    const plan = buildPlan(
      makeInput({ schedule: { ...makeInput().schedule, start: '2026-10-15', weeks: 1 } }),
      catalog,
    );
    // Thursday start: Friday, then Monday and Wednesday of the same plan week.
    expect(plan.sessions.map((s) => [s.id, s.week])).toEqual([
      ['2026-10-16', 0],
      ['2026-10-19', 0],
      ['2026-10-21', 0],
    ]);
  });

  it('prescribes 3, 2, 1 reps in reserve and then a deload', () => {
    const plan = buildPlan(makeInput(), catalog);
    const byWeek = [0, 1, 2, 3].map((w) => plan.sessions.find((s) => s.week === w));
    expect(byWeek.map((s) => s?.rir)).toEqual([3, 2, 1, 4]);
    expect(byWeek.map((s) => s?.deload)).toEqual([false, false, false, true]);
  });

  it('repeats week three when deloads are switched off', () => {
    const plan = buildPlan(
      makeInput({ schedule: { ...makeInput().schedule, deload: false } }),
      catalog,
    );
    expect([0, 1, 2, 3].map((w) => plan.sessions.find((s) => s.week === w)?.rir)).toEqual([
      3, 2, 1, 1,
    ]);
    expect(plan.sessions.some((s) => s.deload)).toBe(false);
  });

  it('starts a new block every four weeks', () => {
    const plan = buildPlan(makeInput({ schedule: { ...makeInput().schedule, weeks: 8 } }), catalog);
    expect([4, 5, 6, 7].map((w) => plan.sessions.find((s) => s.week === w)?.rir)).toEqual([
      3, 2, 1, 4,
    ]);
  });

  it('removes one set per exercise in a deload week, but keeps at least two', () => {
    const plan = buildPlan(makeInput(), catalog);
    const normal = plan.sessions.find((s) => s.week === 0 && s.template === 'FA');
    const deload = plan.sessions.find((s) => s.week === 3 && s.template === 'FA');
    // The 45 minutes are all training now (warm-up and cool-down are outside them): more sets.
    expect(normal?.items.map((i) => i.sets)).toEqual([4, 2, 4, 3, 3, 3]);
    expect(deload?.items.map((i) => i.sets)).toEqual([3, 2, 3, 2, 2, 2]);
  });

  it('keeps session ids stable when sessions are shifted', () => {
    const plain = buildPlan(makeInput(), catalog);
    const shifted = buildPlan(makeInput({ shifts: [{ at: '2026-10-16', days: 2 }] }), catalog);

    expect(shifted.sessions.map((s) => s.id)).toEqual(plain.sessions.map((s) => s.id));
    expect(shifted.sessions.slice(0, 4).map((s) => [s.date, s.shift])).toEqual([
      ['2026-10-12', 0],
      ['2026-10-14', 0],
      ['2026-10-18', 2],
      ['2026-10-21', 2],
    ]);
  });

  it('adds up several shifts and ignores empty ones', () => {
    const plan = buildPlan(
      makeInput({
        shifts: [
          { at: '2026-10-16', days: 2 },
          { at: '2026-10-26', days: 3 },
          { at: '2026-10-12', days: 0 },
        ],
      }),
      catalog,
    );
    expect(plan.sessions.find((s) => s.id === '2026-10-14')?.shift).toBe(0);
    expect(plan.sessions.find((s) => s.id === '2026-10-23')?.shift).toBe(2);
    expect(plan.sessions.find((s) => s.id === '2026-10-26')?.date).toBe('2026-10-31');
  });
});

describe('candidates', () => {
  it('lists weighted exercises before bodyweight ones', () => {
    const types = candidates('squat', { db: true }, catalog.list).map((e) => e.type);
    expect(types.indexOf('reps')).toBeGreaterThan(types.lastIndexOf('weighted'));
  });

  it('only offers exercises that are doable with the owned equipment', () => {
    const ids = candidates('push_horizontal', {}, catalog.list).map((e) => e.id);
    expect(ids).toContain('Pushups');
    expect(ids).not.toContain('Dumbbell_Bench_Press');
  });
});

describe('fillTemplate', () => {
  const fill = (template: TemplateId, patch = {}) =>
    fillTemplate(template, makeInput(patch), catalog);

  it('never repeats an exercise within a session', () => {
    for (const template of Object.keys(TEMPLATES) as TemplateId[]) {
      const ids = fill(template, { equipment: ALL_EQUIPMENT }).map((p) => p.exerciseId);
      expect(new Set(ids).size, template).toBe(ids.length);
    }
  });

  it('never picks two members of one progression chain in one template', () => {
    const inputs = [
      makeInput({ equipment: ALL_EQUIPMENT }),
      andreaInput(['chest', 'back']),
      ...scenarios.map((s) => s.input),
    ];
    for (const input of inputs)
      for (const template of Object.keys(TEMPLATES) as TemplateId[]) {
        const chains = fillTemplate(template, input, catalog).map((p) =>
          chainKey(requireExercise(p.exerciseId), catalog.byId),
        );
        expect(new Set(chains).size, template).toBe(chains.length);
      }
  });

  it('rotates variants so A, B and C days pick different exercises for a pattern', () => {
    const pushOf = (template: TemplateId) =>
      fill(template).find((p) => p.pattern === 'push_horizontal')?.exerciseId;
    expect(new Set([pushOf('FA'), pushOf('FB'), pushOf('FC')]).size).toBe(3);
  });

  it('never picks swap-only exercises while a regular one fits', () => {
    for (const template of Object.keys(TEMPLATES) as TemplateId[]) {
      for (const pick of fill(template, { equipment: ALL_EQUIPMENT })) {
        expect(requireExercise(pick.exerciseId).swapOnly, pick.exerciseId).toBeUndefined();
      }
    }
  });

  it('uses a swap-only exercise when nothing else is available', () => {
    const regularGlute = catalog.list.filter((e) => e.patterns.includes('glute') && !e.swapOnly);
    const excluded = Object.fromEntries(regularGlute.map((e) => [e.id, true as const]));
    const glute = fill('LA', { equipment: {}, excluded }).find((p) => p.pattern === 'glute');
    expect(glute && requireExercise(glute.exerciseId).swapOnly).toBe(true);
  });

  it.each([['rear_delts', 'delts', 'UB', 4]] as const)(
    'falls back from %s to %s',
    (_from, to, template, index) => {
      // Dumbbells without a bench or bar: no pull-ups, flyes or band work.
      const picks = fill(template, { equipment: { db: true }, excluded: { Reverse_Flyes: true } });
      expect(picks.find((p) => p.key === `${template}|${index}`)?.pattern).toBe(to);
    },
  );

  it.each([
    ['UA', 3],
    ['UB', 7],
  ] as const)(
    'a fallback onto a pattern the session already has takes another pattern of the zone, or is dropped (%s slot %i)',
    (template, index) => {
      const picks = fill(template, { equipment: { db: true }, excluded: { Reverse_Flyes: true } });
      const patterns = picks.map((p) => p.pattern);
      expect(new Set(patterns).size).toBe(patterns.length);
      const slot = picks.find((p) => p.key === `${template}|${index}`);
      if (slot)
        expect(zoneOfPattern(slot.pattern)).toBe(zoneOfPattern(TEMPLATES[template].slots[index]!));
    },
  );

  it('no template gives two exercises of one movement pattern, whatever the equipment', () => {
    for (const equipment of [ALL_EQUIPMENT, { db: true }, {}, { box: true, bar: true }]) {
      for (const template of Object.keys(TEMPLATES) as TemplateId[]) {
        const patterns = fill(template, { equipment }).flatMap(
          (p) => catalog.byId.get(p.exerciseId)!.patterns,
        );
        expect(new Set(patterns).size, template).toBe(patterns.length);
      }
    }
  });

  it('drops a slot when neither the pattern nor its fallback can be filled', () => {
    const everyCalfExcluded = Object.fromEntries(
      catalog.list.filter((e) => e.patterns.includes('calves')).map((e) => [e.id, true as const]),
    );
    const picks = fill('LA', { excluded: everyCalfExcluded });
    expect(picks.some((p) => p.pattern === 'calves')).toBe(false);
    expect(picks).toHaveLength(TEMPLATES.LA.slots.length - 1);
  });

  it('applies the swap the user chose for a slot', () => {
    const picks = fill('FA', { swaps: { 'FA|0': 'Dumbbell_Squat' } });
    expect(picks[0]).toEqual({ key: 'FA|0', pattern: 'squat', exerciseId: 'Dumbbell_Squat' });
  });

  it.each([
    ['needs equipment that is not owned', { 'FA|0': 'Barbell_Squat' }, {}],
    ['is excluded', { 'FA|0': 'Dumbbell_Squat' }, { Dumbbell_Squat: true as const }],
    ['does not exist', { 'FA|0': 'No_Such_Exercise' }, {}],
  ])('ignores a swap that %s', (_label, swaps, excluded) => {
    const picks = fill('FA', { swaps, excluded });
    expect(picks[0]?.exerciseId).toBe('Goblet_Squat');
  });

  it('ignores a swap that would duplicate an earlier exercise of the session', () => {
    const picks = fill('FA', { swaps: { 'FA|3': 'Goblet_Squat' } });
    expect(picks[0]?.exerciseId).toBe('Goblet_Squat');
    expect(picks[3]?.exerciseId).not.toBe('Goblet_Squat');
  });

  it('never picks an excluded exercise', () => {
    const picks = fill('FA', { excluded: { Goblet_Squat: true, Plank: true } });
    expect(picks.map((p) => p.exerciseId)).not.toContain('Goblet_Squat');
    expect(picks.map((p) => p.exerciseId)).not.toContain('Plank');
  });
});

describe('muscles to favor: choice of exercises', () => {
  const plan = (focus: FocusGroup[]) => buildPlan(andreaInput(focus), catalog);
  const fillFA = (patch = {}) => fillTemplate('FA', makeInput(patch), catalog);

  it('reaches the weekly sets the favored muscles need within 45 minutes', () => {
    const p = plan(['chest', 'back']);
    const volume = weeklyVolume(p, catalog);
    expect(volume.chest ?? 0).toBeGreaterThanOrEqual(8);
    expect(volume.lats ?? 0).toBeGreaterThanOrEqual(9);
    for (const s of p.sessions) expect(s.minutes).toBeLessThanOrEqual(45);
  });

  it('picks an exercise with the chest as primary for push_horizontal', () => {
    const pick = fillFA({ equipment: ALL_EQUIPMENT, focus: ['chest'] }).find(
      (i) => i.pattern === 'push_horizontal',
    );
    expect(requireExercise(pick?.exerciseId ?? '').primary).toContain('chest');
  });

  it('turns a calves slot into a pattern of the favored group', () => {
    const calves = (focus: FocusGroup[]) =>
      fillFA({ equipment: ALL_EQUIPMENT, focus }).find((i) => i.key === 'FA|7')?.pattern;
    expect(calves([])).toBe('calves');
    expect(['push_horizontal', 'chest_fly']).toContain(calves(['chest']));
    // Only one exercise per pattern: the template's own calves slot gives way to another pattern.
    const focused = fillFA({ equipment: ALL_EQUIPMENT, focus: ['calves'] });
    expect(focused.filter((i) => i.pattern === 'calves')).toHaveLength(1);
  });

  it('keeps the slot when no feasible exercise trains the favored group', () => {
    const patterns = (patch = {}) =>
      fillFA({ equipment: { box: true }, ...patch }).map((i) => i.pattern);
    expect(patterns({ focus: ['calves'] })).toEqual(expect.arrayContaining(patterns()));
    expect(new Set(patterns({ focus: ['calves'] })).size).toBe(
      patterns({ focus: ['calves'] }).length,
    );
  });

  it('keeps a manual swap saved on a replaced slot', () => {
    const swap = candidates('chest_fly', ALL_EQUIPMENT, catalog.list)[0];
    const picks = fillFA({
      equipment: ALL_EQUIPMENT,
      focus: ['chest'],
      swaps: { 'FA|7': swap?.id ?? '' },
    });
    expect(picks.find((i) => i.key === 'FA|7')?.exerciseId).toBe(swap?.id);
  });

  it('plans the abs and keeps every session within the time', () => {
    const p = plan(['abs']);
    for (const s of p.sessions) expect(s.minutes).toBeLessThanOrEqual(45);
    expect(weeklyVolume(p, catalog).abs ?? 0).toBeGreaterThan(
      weeklyVolume(plan([]), catalog).abs ?? 0,
    );
  });
});

describe('fitToTime', () => {
  const fit = (
    minutes: number,
    goal: Goal = 'hypertrophy',
    template: TemplateId = 'FA',
    focus: FocusGroup[] = [],
  ) => {
    const input = makeInput({
      focus,
      profile: { ...makeInput().profile, goal },
      schedule: { ...makeInput().schedule, minutes },
      equipment: ALL_EQUIPMENT,
    });
    return fitToTime(fillTemplate(template, input, catalog), input, catalog);
  };

  it.each([20, 30, 45, 60, 90, 120])('stays within a %i minute budget', (minutes) => {
    expect(fit(minutes).minutes).toBeLessThanOrEqual(minutes);
  });

  it('caps the number of exercises at about one per 7.5 minutes, between 3 and 8', () => {
    expect(fit(20).items.length).toBeLessThanOrEqual(3);
    expect(fit(45).items.length).toBeLessThanOrEqual(6);
    expect(fit(120).items).toHaveLength(8);
  });

  it('gives every kept exercise between two and four sets', () => {
    for (const minutes of [20, 45, 90, 120]) {
      for (const item of fit(minutes).items) {
        expect(item.sets).toBeGreaterThanOrEqual(2);
        expect(item.sets).toBeLessThanOrEqual(4);
      }
    }
  });

  it('reserves a fourth set for compound exercises', () => {
    for (const item of fit(120).items) {
      const e = requireExercise(item.exerciseId);
      const coreHold = e.type === 'timed' && zoneOf(e) === 'core';
      if (!e.compound && !coreHold) expect(item.sets).toBeLessThanOrEqual(3);
    }
    expect(fit(120).items.some((i) => i.sets === 4)).toBe(true);
  });

  it('gives the holds of the core zone (plank) four sets too, from level 2, but not for endurance', () => {
    const plank = requireExercise('Plank');
    expect(maxSets(2, plank, false, 'hypertrophy')).toBe(4);
    expect(maxSets(3, plank, false, 'strength')).toBe(4);
    expect(maxSets(1, plank, false, 'hypertrophy')).toBe(2);
    expect(maxSets(2, plank, false, 'endurance')).toBe(3);
    // Core exercises that are not holds keep the old limit.
    expect(maxSets(2, requireExercise('Crunches'), false, 'hypertrophy')).toBe(3);
    expect(fit(120).items.find((i) => i.pattern === 'core')?.sets).toBe(4);
  });

  it('never goes above three sets for the endurance goal', () => {
    expect(Math.max(...fit(120, 'endurance').items.map((i) => i.sets))).toBe(3);
  });

  it('keeps the first exercise even when the budget is too small for it', () => {
    const plan = fit(1);
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]?.sets).toBe(2);
  });

  describe('with muscles to favor', () => {
    const has = (plan: ReturnType<typeof fit>, pattern: string) =>
      plan.items.some((i) => i.pattern === pattern);

    it('keeps the abs exercise at 35 minutes only when abs are favored', () => {
      expect(has(fit(35), 'core')).toBe(false);
      expect(has(fit(35, 'hypertrophy', 'FA', ['abs']), 'core')).toBe(true);
    });

    it('keeps the order of the exercises in the output', () => {
      const keys = fit(35, 'hypertrophy', 'FA', ['abs']).items.map((i) =>
        Number(i.key.split('|')[1]),
      );
      expect(keys).toEqual([...keys].sort((a, b) => a - b));
    });

    it('gives a favored isolation exercise a fourth set, and not an unfavored one', () => {
      const sets = (plan: ReturnType<typeof fit>, pattern: string) =>
        plan.items.find((i) => i.pattern === pattern)?.sets;
      expect(sets(fit(120), 'biceps')).toBe(3);
      expect(sets(fit(120, 'hypertrophy', 'FA', ['arms']), 'biceps')).toBe(4);
      expect(sets(fit(120, 'hypertrophy', 'FA', ['arms']), 'core')).toBe(4); // a hold of the core zone
    });

    it('adds weekly biceps sets within the time budget', () => {
      const biceps = (focus: FocusGroup[]) => {
        const input = makeInput({
          focus,
          equipment: { db: true, box: true, bar: true },
          equipmentConfig: { ...makeInput().equipmentConfig, db: [3, 10] },
        });
        const plan = buildPlan(input, catalog);
        const minutes = Math.max(...plan.sessions.map((s) => s.minutes));
        return { sets: weeklyVolume(plan, catalog).biceps ?? 0, minutes };
      };
      expect(biceps(['arms']).sets).toBeGreaterThan(biceps([]).sets);
      expect(biceps(['arms']).minutes).toBeLessThanOrEqual(45);
    });
  });

  it('returns an empty plan for an empty template', () => {
    expect(fitToTime([], makeInput(), catalog)).toEqual({ items: [], minutes: 0 });
  });

  it('rejects picks that are not in the catalog', () => {
    expect(() =>
      fitToTime([{ key: 'FA|0', pattern: 'squat', exerciseId: 'Nope' }], makeInput(), catalog),
    ).toThrow(/Unknown exercise/);
  });
});

describe('rep ranges, rest and set duration', () => {
  const squat = requireExercise('Goblet_Squat'); // compound
  const curl = requireExercise('Dumbbell_Bicep_Curl'); // isolation

  it('uses the goal ranges for compound and isolation exercises', () => {
    expect(repRange(squat, 'hypertrophy')).toEqual(GOALS.hypertrophy.compound);
    expect(repRange(curl, 'hypertrophy')).toEqual(GOALS.hypertrophy.isolation);
    expect(repRange(squat, 'strength')).toEqual({ target: 5, min: 4, max: 6 });
  });

  it('lets an exercise override the range', () => {
    const swing = requireExercise('One-Arm_Kettlebell_Swings');
    expect(repRange(swing, 'strength')).toEqual({ target: 15, min: 12, max: 20 });
  });

  it('rests longer after compound exercises and for strength', () => {
    expect(restSeconds(squat, 'hypertrophy')).toBe(105);
    expect(restSeconds(curl, 'hypertrophy')).toBe(70);
    expect(restSeconds(squat, 'strength')).toBe(150);
    expect(restSeconds(curl, 'endurance')).toBe(45);
  });

  it('estimates set duration from reps, holds and sides', () => {
    expect(setSeconds(squat, 8)).toBe(8 * 3.5 + 8);
    expect(setSeconds(requireExercise('Plank'), 0)).toBe(75 * 0.8 + 8);
    expect(setSeconds(requireExercise('One-Arm_Dumbbell_Row'), 8)).toBe((8 * 3.5 + 8) * 2);
  });
});

describe('buildPlan: personal plan', () => {
  const day = {
    weekday: 0,
    name: 'Push',
    items: [{ exerciseId: 'Pushups', sets: 3, repsMin: 8, repsMax: 12, rest: 90 }],
  };
  const custom = (patch = {}) =>
    buildPlan(makeInput({ planMode: 'custom', customPlan: [day], ...patch }), catalog);

  it('has a session on every weekday of the plan, with the own prescription', () => {
    const plan = custom({ schedule: { ...makeInput().schedule, deload: false } });
    expect(plan.sessions).toHaveLength(4);
    for (const session of plan.sessions) {
      expect(session.template).toBe('C0');
      expect(session.items).toHaveLength(1);
      expect(session.items[0]).toMatchObject({
        key: 'C0|0',
        sets: 3,
        reps: { min: 8, max: 12, target: 12 },
        rest: 90,
      });
    }
  });

  it('reduces the sets in the deload week like generated plans', () => {
    const plan = custom();
    expect(plan.sessions.map((s) => s.items[0]?.sets)).toEqual([3, 3, 3, 2]);
  });

  it('skips unknown exercises without throwing', () => {
    const plan = custom({
      customPlan: [
        {
          ...day,
          items: [{ exerciseId: 'nope', sets: 3, repsMin: 8, repsMax: 12, rest: 60 }, ...day.items],
        },
      ],
    });
    expect(plan.sessions[0]?.items.map((i) => i.exerciseId)).toEqual(['Pushups']);
  });

  it('has no sessions for an empty plan', () => {
    expect(custom({ customPlan: [] }).sessions).toEqual([]);
  });

  it('honors a swap of the slot', () => {
    const plan = custom({ swaps: { 'C0|0': 'Dumbbell_Bench_Press' } });
    expect(plan.sessions[0]?.items[0]?.exerciseId).toBe('Dumbbell_Bench_Press');
  });
});

describe('buildPlan: levels, minors and gates', () => {
  const zeros = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 } as const;
  const withLevels = (
    levels: EngineInput['profile']['levels'],
    patch: Partial<EngineInput> = {},
  ) => {
    const base = makeInput();
    return makeInput({ profile: { ...base.profile, levels }, ...patch });
  };

  it('keeps every session easy when all zones are level 0', () => {
    const plan = buildPlan(withLevels(zeros), catalog);
    expect(plan.sessions.length).toBeGreaterThan(0);
    for (const session of plan.sessions) {
      expect(session.items.length).toBeLessThanOrEqual(5);
      let seenWeighted = false;
      for (const item of session.items) {
        const e = requireExercise(item.exerciseId);
        expect(item.sets).toBeGreaterThanOrEqual(1);
        expect(item.sets).toBeLessThanOrEqual(2);
        expect(e.partner).not.toBe('required');
        expect(e.level).toBe('beginner');
        if (e.type === 'weighted') seenWeighted = true;
        else expect(seenWeighted).toBe(false);
      }
    }
  });

  it('picks the level-0 chain variants even though they are swap-only', () => {
    const ids = buildPlan(withLevels(zeros, { equipment: {} }), catalog).sessions.flatMap((s) =>
      s.items.map((i) => i.exerciseId),
    );
    expect(ids).toEqual(expect.arrayContaining(['Wall_Push-Up', 'Chair_Sit_To_Stand']));
  });

  it('picks Knee_Push-Up instead of Wall_Push-Up at level 1', () => {
    const ones = { push: 1, pull: 1, legs: 1, posterior: 1, core: 1 } as const;
    const ids = buildPlan(withLevels(ones, { equipment: {} }), catalog).sessions.flatMap((s) =>
      s.items.map((i) => i.exerciseId),
    );
    expect(ids).toContain('Knee_Push-Up');
    expect(ids).not.toContain('Wall_Push-Up');
  });

  it('never prescribes a partner exercise, whatever the level', () => {
    const plan = buildPlan(makeInput({ equipment: ALL_EQUIPMENT }), catalog);
    for (const item of plan.sessions.flatMap((s) => s.items))
      expect(requireExercise(item.exerciseId).partner).not.toBe('required');
  });

  it('gives no weighted exercise under 14', () => {
    const base = makeInput();
    const plan = buildPlan(
      makeInput({ equipment: ALL_EQUIPMENT, profile: { ...base.profile, age: 13 } }),
      catalog,
    );
    expect(plan.sessions.length).toBeGreaterThan(0);
    for (const item of plan.sessions.flatMap((s) => s.items))
      expect(requireExercise(item.exerciseId).type).not.toBe('weighted');
  });

  it('gives 14-17 year olds no weighted exercise with fewer than 8 reps', () => {
    const base = makeInput();
    for (const goal of ['hypertrophy', 'strength', 'endurance'] as const) {
      const plan = buildPlan(
        makeInput({ equipment: ALL_EQUIPMENT, profile: { ...base.profile, age: 16, goal } }),
        catalog,
      );
      const weighted = plan.sessions
        .flatMap((s) => s.items)
        .filter((i) => requireExercise(i.exerciseId).type === 'weighted');
      expect(weighted.length).toBeGreaterThan(0);
      for (const item of weighted) {
        expect(item.reps.min).toBeGreaterThanOrEqual(8);
        expect(item.reps.target).toBeGreaterThanOrEqual(item.reps.min);
        expect(item.reps.max).toBeGreaterThanOrEqual(item.reps.target);
      }
    }
  });

  it('builds no sessions without age or when the safety check flagged', () => {
    const base = makeInput();
    const noAge = makeInput({ profile: { ...base.profile, age: null } });
    expect(buildPlan(noAge, catalog).sessions).toEqual([]);
    expect(buildPlan(makeInput({ safety: { flagged: true } }), catalog).sessions).toEqual([]);
    expect(
      buildPlan(makeInput({ safety: { flagged: false } }), catalog).sessions.length,
    ).toBeGreaterThan(0);
  });
});

describe('buildPlan: under 14 with swaps, custom plans and lowered age', () => {
  const base = makeInput();
  const minor = { ...base.profile, age: 12 };
  const ids = (plan: Plan) => plan.sessions.flatMap((s) => s.items.map((i) => i.exerciseId));

  it('ignores a weighted swap under 14 and keeps the normal choice', () => {
    const input = makeInput({ equipment: ALL_EQUIPMENT, profile: minor });
    const normal = buildPlan(input, catalog);
    const slot = normal.sessions[0]!.items.find((i) => i.pattern === 'squat')!;
    const swapped = buildPlan(
      { ...input, swaps: { [slot.key]: 'Dumbbell_Squat', 'FA|0': 'Dumbbell_Squat' } },
      catalog,
    );
    expect(ids(swapped)).toEqual(ids(normal));
    for (const id of ids(swapped)) expect(requireExercise(id).type).not.toBe('weighted');
  });

  it('replaces a weighted exercise of a personal plan under 14 with a bodyweight one', () => {
    const day = {
      weekday: 0,
      name: 'Push',
      items: [{ exerciseId: 'Dumbbell_Bench_Press', sets: 3, repsMin: 8, repsMax: 12, rest: 90 }],
    };
    const plan = buildPlan(
      makeInput({
        equipment: ALL_EQUIPMENT,
        profile: minor,
        planMode: 'custom',
        customPlan: [day],
        swaps: { 'C0|0': 'Dumbbell_Squat' },
      }),
      catalog,
    );
    expect(ids(plan).length).toBeGreaterThan(0);
    for (const id of ids(plan)) expect(requireExercise(id).type).not.toBe('weighted');
  });

  it('keeps every zone at level 1 or less when the age is lowered below 14', () => {
    const twos = { push: 2, pull: 2, legs: 2, posterior: 2, core: 2 } as const;
    const adult = { ...base.profile, levels: twos, age: 30 };
    const input = makeInput({ equipment: ALL_EQUIPMENT, profile: { ...adult, age: 12 } });
    const plan = buildPlan(input, catalog);
    expect(ids(plan).length).toBeGreaterThan(0);
    for (const id of ids(plan)) expect(requireExercise(id).level).toBe('beginner');
    expect(ids(plan)).toEqual(
      ids(
        buildPlan(
          { ...input, profile: { ...adult, age: 12, levels: levelsOf('beginner') } },
          catalog,
        ),
      ),
    );
  });
});

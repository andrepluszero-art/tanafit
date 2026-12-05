import { describe, expect, it } from 'vitest';

import { requireExercise, zoneOfPattern } from '@/data';

import { TEMPLATES } from '../constants';
import { weekday } from '../dates';
import { buildPairPlan, pairInput } from '../pair';
import { buildPlan, fillTemplate } from '../plan';
import type { EngineInput, LoadedSession, ZoneLevel } from '../types';
import { andreaInput, catalog, makeInput } from './helpers';

const TODAY = '2026-10-12';

const same = (n: ZoneLevel) => ({ push: n, pull: n, legs: n, posterior: n, core: n });

/** Andrea's reference setup: Monday, Wednesday, Friday, 45 minutes, dumbbells 3/10, pull-up bar, no bench. */
function host(): EngineInput {
  const base = andreaInput([]);
  return { ...base, schedule: { ...base.schedule, days: [0, 2, 4], weeks: 4 } };
}

function partnerOf(age: number, level: ZoneLevel, patch: Partial<EngineInput> = {}): EngineInput {
  const base = makeInput();
  return makeInput({
    profile: { ...base.profile, age, levels: same(level) },
    // What the host owns is not the partner's: it must be ignored.
    equipment: { bench: true },
    bodyWeights: [{ date: '2026-10-11', kg: 60 }],
    ...patch,
  });
}

const weighted = (s: LoadedSession) =>
  s.items.filter((i) => requireExercise(i.exerciseId).type === 'weighted');

describe('pairInput', () => {
  it('takes the calendar and the kit from the host and the person from the partner', () => {
    const h = host();
    const p = partnerOf(30, 0, { swaps: { 'FA|0': 'Bodyweight_Squat' } });
    const input = pairInput(h, p);
    expect(input.schedule).toBe(h.schedule);
    expect(input.equipment).toBe(h.equipment);
    expect(input.equipmentConfig).toBe(h.equipmentConfig);
    expect(input.focus).toBe(h.focus);
    expect(input.planMode).toBe(h.planMode);
    expect(input.profile).toBe(p.profile);
    expect(input.swaps).toBe(p.swaps);
    expect(input.bodyWeights).toBe(p.bodyWeights);
  });
});

describe('buildPairPlan: shared sessions', () => {
  const h = host();
  const hostSessions = buildPlan(h, catalog).sessions;

  it('keeps only the sessions on the days in common', () => {
    const plan = buildPairPlan(h, partnerOf(30, 0), [0, 4], catalog, TODAY);
    expect(plan.sessions.length).toBeGreaterThan(0);
    expect(plan.sessions.every((s) => [0, 4].includes(weekday(s.id)))).toBe(true);
    const expected = hostSessions.filter((s) => [0, 4].includes(weekday(s.id)));
    expect(plan.sessions.map((s) => s.id)).toEqual(expected.map((s) => s.id));
  });

  it('has no sessions without days in common', () => {
    expect(buildPairPlan(h, partnerOf(30, 0), [], catalog, TODAY).sessions).toEqual([]);
  });

  it('uses the ids, dates and templates of the host', () => {
    const shifted = { ...h, shifts: [{ at: '2026-10-19', days: 2 }] };
    const hostOf = new Map(buildPlan(shifted, catalog).sessions.map((s) => [s.id, s]));
    const plan = buildPairPlan(shifted, partnerOf(16, 1), [0, 2, 4], catalog, TODAY);
    expect(plan.split).toEqual(buildPlan(shifted, catalog).split);
    for (const s of plan.sessions) {
      const mine = hostOf.get(s.id);
      expect(mine).toBeDefined();
      expect([s.date, s.shift, s.week, s.template, s.deload, s.rir]).toEqual([
        mine?.date,
        mine?.shift,
        mine?.week,
        mine?.template,
        mine?.deload,
        mine?.rir,
      ]);
    }
  });

  it('aligns the slot keys: the same slot of the same template, in the same zone', () => {
    const hostOf = new Map(hostSessions.map((s) => [s.id, s]));
    for (const partner of [partnerOf(30, 0), partnerOf(16, 1), partnerOf(12, 0)]) {
      for (const s of buildPairPlan(h, partner, [0, 2, 4], catalog, TODAY).sessions) {
        const slots = TEMPLATES[s.template as keyof typeof TEMPLATES].slots.length;
        const mine = hostOf.get(s.id);
        for (const item of s.items) {
          expect(item.key.startsWith(`${s.template}|`)).toBe(true);
          expect(Number(item.key.split('|')[1])).toBeLessThan(slots);
          const hostItem = mine?.items.find((i) => i.key === item.key);
          if (hostItem) expect(zoneOfPattern(item.pattern)).toBe(zoneOfPattern(hostItem.pattern));
        }
      }
    }
  });

  it("ignores the host's own progress: only the partner's done sessions count", () => {
    const partner = partnerOf(30, 1);
    const alone = buildPairPlan(h, partner, [0, 2, 4], catalog, TODAY);
    const hostDone = {
      ...h,
      done: Object.fromEntries(hostSessions.map((s) => [s.id, true as const])),
    };
    expect(buildPairPlan(hostDone, partner, [0, 2, 4], catalog, TODAY)).toEqual(alone);
  });
});

describe('buildPairPlan: variants and rules of the partner', () => {
  const h = host();

  it('gives easier variants where the partner has lower levels', () => {
    const [mine] = buildPlan(h, catalog).sessions;
    const first = (level: ZoneLevel) =>
      buildPairPlan(h, partnerOf(30, level), [0, 2, 4], catalog, TODAY).sessions[0];
    expect(mine?.items[0]?.exerciseId).toBe('Goblet_Squat'); // the host: level 2
    expect(first(0)?.items[0]?.exerciseId).toBe('Chair_Sit_To_Stand');
    expect(first(1)?.items[0]?.exerciseId).toBe('Bodyweight_Squat');
    expect(first(0)?.items.find((i) => i.key === 'FA|1')?.exerciseId).toBe('Wall_Push-Up');
    expect(first(1)?.items.find((i) => i.key === 'FA|1')?.exerciseId).toBe('Knee_Push-Up');
  });

  it('gives a 12 year old nothing weighted', () => {
    const plan = buildPairPlan(h, partnerOf(12, 0), [0, 2, 4], catalog, TODAY);
    expect(plan.sessions.length).toBeGreaterThan(0);
    for (const s of plan.sessions) {
      expect(weighted(s)).toEqual([]);
      expect(s.items.every((i) => i.prescription.type !== 'weighted')).toBe(true);
    }
  });

  it('lets a 16 year old do weighted exercises, never under 8 reps', () => {
    const plan = buildPairPlan(h, partnerOf(16, 1), [0, 2, 4], catalog, TODAY);
    const all = plan.sessions.flatMap(weighted);
    expect(all.length).toBeGreaterThan(0);
    for (const item of all) expect(item.reps.min).toBeGreaterThanOrEqual(8);
  });

  it('uses only the shared equipment: no bench, dumbbells of 3 and 10 kg', () => {
    const plan = buildPairPlan(h, partnerOf(16, 1), [0, 2, 4], catalog, TODAY);
    for (const item of plan.sessions.flatMap((s) => s.items)) {
      expect(requireExercise(item.exerciseId).equipment).not.toContain('bench');
      if (item.prescription.type === 'weighted') {
        expect(item.prescription.options.every((w) => [3, 10].includes(w))).toBe(true);
      }
    }
  });

  it("computes the loads from the partner's own capacities", () => {
    const plain = partnerOf(30, 0);
    const fit = partnerOf(30, 0, { carried: { 'Wall_Push-Up': 18 } });
    const capacity = (host: EngineInput, p: EngineInput) =>
      buildPairPlan(host, p, [0, 2, 4], catalog, TODAY).sessions[0]?.items.find(
        (i) => i.exerciseId === 'Wall_Push-Up',
      )?.prescription.capacity;
    expect(capacity(h, fit)).toBe(18);
    expect(capacity(h, plain)).not.toBe(18); // The host's carried capacities do not leak into the partner.    expect(capacity({ ...h, carried: { 'Wall_Push-Up': 18 } }, plain)).toBe(capacity(h, plain));
  });

  it("starts from the partner's own test", () => {
    const test = {
      date: TODAY,
      push: { variant: 'floor' as const, reps: 20 },
      chairStand: 20,
      bridge: 25,
      plank: null,
    };
    const tested = partnerOf(30, 2, { fitnessTest: test });
    const first = buildPairPlan(h, tested, [0, 2, 4], catalog, TODAY).sessions[0];
    const push = first?.items.find((i) => i.key === 'FA|1');
    expect(push?.prescription.type).toBe('reps');
    expect(push?.exerciseId).not.toBe('Wall_Push-Up');
  });
});

describe('buildPairPlan: a slot without a variant for the partner', () => {
  // A 12 year old at level 0 with the host's kit of a gym: nothing weighted, no bench.
  const gym = makeInput({
    schedule: { days: [0, 2, 4], minutes: 45, start: TODAY, weeks: 1, deload: true },
    equipment: { db: true, bar: true, bench: true },
  });
  const child = partnerOf(12, 0);

  it('takes another pattern of the same zone when the pattern has nothing', () => {
    const input = pairInput(gym, child);
    const without = fillTemplate('FB', { ...input, zoneFallback: false }, catalog);
    const withFallback = fillTemplate('FB', input, catalog);
    const added = withFallback.filter((p) => !without.some((w) => w.key === p.key));
    expect(added.length).toBeGreaterThan(0);
    for (const pick of added) {
      const exercise = requireExercise(pick.exerciseId);
      expect(exercise.type).not.toBe('weighted');
      expect(exercise.level).toBe('beginner');
    }
    // The slot was the shoulders press: the fallback stays in its zone.
    const slot = TEMPLATES.FB.slots[Number(added[0]?.key.split('|')[1])];
    expect(slot && zoneOfPattern(slot)).toBe(added[0] && zoneOfPattern(added[0].pattern));
  });

  it('never changes a solo plan', () => {
    const solo = { ...child, schedule: gym.schedule, equipment: gym.equipment };
    for (const id of Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]) {
      expect(fillTemplate(id, solo, catalog)).toEqual(
        fillTemplate(id, { ...solo, zoneFallback: undefined }, catalog),
      );
    }
  });

  it('leaves the slot out with a dropped notice only when nothing exists', () => {
    const plan = buildPairPlan(gym, child, [0, 2, 4], catalog, TODAY);
    const fc = plan.sessions.find((s) => s.template === 'FC');
    const hostFc = buildPlan(gym, catalog).sessions.find((s) => s.template === 'FC');
    const missing = hostFc?.items.find((i) => !fc?.items.some((x) => x.key === i.key));
    expect(missing).toBeDefined();
    const dropped = (fc?.notices ?? []).filter((n) => n.kind === 'dropped');
    expect(dropped.map((n) => n.exerciseId)).toContain('Side_Lateral_Raise');
    // Every notice names an exercise of the host that the partner does not do.
    for (const n of dropped) {
      expect(hostFc?.items.some((i) => i.exerciseId === n.exerciseId)).toBe(true);
      expect(fc?.items.some((i) => i.exerciseId === n.exerciseId)).toBe(false);
    }
  });

  it('gives no notice for a slot cut only by the time budget', () => {
    const plan = buildPairPlan(gym, child, [0, 2, 4], catalog, TODAY);
    const fa = plan.sessions.find((s) => s.template === 'FA');
    const hostFa = buildPlan(gym, catalog).sessions.find((s) => s.template === 'FA');
    // The host's plank has no place in the partner's session, but the slot was not impossible.
    expect(hostFa?.items.some((i) => i.key === 'FA|5')).toBe(true);
    expect(fa?.items.some((i) => i.key === 'FA|5')).toBe(false);
    expect(fa?.notices?.some((n) => n.kind === 'dropped')).toBeFalsy();
  });
});

describe('buildPairPlan: the personal plan of the host', () => {
  const day = {
    weekday: 0,
    name: 'Mio',
    items: [
      { exerciseId: 'Hanging_Leg_Raise', sets: 3, repsMin: 6, repsMax: 10, rest: 90 },
      { exerciseId: 'Freehand_Jump_Squat', sets: 3, repsMin: 6, repsMax: 10, rest: 90 },
      { exerciseId: 'Dumbbell_Rear_Lunge', sets: 3, repsMin: 6, repsMax: 10, rest: 90 },
      { exerciseId: 'Pushups', sets: 3, repsMin: 8, repsMax: 12, rest: 90 },
    ],
  };
  const gym = makeInput({
    schedule: { days: [0], minutes: 60, start: TODAY, weeks: 1, deload: false },
    equipment: { db: true, bar: true, bench: true },
    planMode: 'custom',
    customPlan: [day],
  });
  const exercisesOf = (partner: EngineInput) =>
    buildPairPlan(gym, partner, [0], catalog, TODAY).sessions[0];

  it("gives a level 0 beginner only exercises allowed to them, not the owner's advanced ones", () => {
    const session = exercisesOf(partnerOf(30, 0));
    expect(session?.items.length).toBeGreaterThan(0);
    for (const item of session?.items ?? []) {
      const exercise = requireExercise(item.exerciseId);
      expect(exercise.level).toBe('beginner');
    }
    expect(session?.items.map((i) => i.exerciseId)).not.toContain('Hanging_Leg_Raise');
    expect(session?.items.map((i) => i.exerciseId)).not.toContain('Freehand_Jump_Squat');
  });

  it('gives a 12 year old at level 0 nothing weighted nor above their level', () => {
    const session = exercisesOf(partnerOf(12, 0));
    for (const item of session?.items ?? []) {
      const exercise = requireExercise(item.exerciseId);
      expect(exercise.type).not.toBe('weighted');
      expect(exercise.level).toBe('beginner');
    }
    expect(session?.items.map((i) => i.exerciseId)).not.toContain('Dumbbell_Rear_Lunge');
  });

  it('keeps what the partner can do and leaves the rest with a dropped notice', () => {
    const session = exercisesOf(partnerOf(30, 2));
    // Level 2: the owner's beginner and intermediate entries stay as they are.
    expect(session?.items.map((i) => i.exerciseId)).toContain('Pushups');
    const hostDropped = (session?.notices ?? []).filter((n) => n.kind === 'dropped');
    const kept = new Set(session?.items.map((i) => i.key));
    expect(kept.size + hostDropped.length).toBeLessThanOrEqual(day.items.length + 1);
  });

  it('never changes a solo personal plan', () => {
    const solo = partnerOf(12, 0, { ...gym, equipment: gym.equipment });
    const plain = buildPlan({ ...solo, planMode: 'custom', customPlan: [day] }, catalog);
    const ids = plain.sessions[0]?.items.map((i) => i.exerciseId);
    expect(ids).toEqual(day.items.map((i) => i.exerciseId)); // untouched: solo rules as before
  });
});

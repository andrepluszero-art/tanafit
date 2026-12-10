import { describe, expect, it } from 'vitest';

import { chainKey, zoneOf } from '@/data';
import { cueFor } from '@/features/workout/cueFor';

import { TIMED_MIN_SECONDS } from '../constants';
import { levelsFromTest } from '../fitnessTest';
import { balanceLoadedWeeks, computeLoads, overrideKey } from '../loads';
import { balanceZone, buildPlan } from '../plan';
import type { EngineInput, FitnessTestResult, LoadedItem, LoadedSession, Sex } from '../types';
import { optimalWeeklySets, weeklyVolume } from '../volume';
import { andreaInput, catalog, makeInput } from './helpers';

/**
 * The four test profiles of spec v2 §6.6. Test results are simulated; the
 * first week of each plan is printed and checked against the rules of the spec.
 */

const START = '2026-10-12'; // a Monday

function test(patch: Partial<FitnessTestResult>): FitnessTestResult {
  return { date: START, push: null, chairStand: null, bridge: null, plank: null, ...patch };
}

type Profile = { name: string; input: EngineInput };

function withTest(
  input: EngineInput,
  result: FitnessTestResult,
  sex: Sex,
  age: number,
): EngineInput {
  return {
    ...input,
    fitnessTest: result,
    profile: { ...input.profile, sex, age, levels: levelsFromTest(result, sex, age) },
  };
}

const base = makeInput();

const andreaTest = test({
  push: { variant: 'floor', reps: 15 },
  chairStand: 15,
  bridge: 20,
  plank: { variant: 'floor', seconds: 45 },
});
// He does 5 pull-ups (and 10 inverted rows): the bar test gives pull L2.
const andrea = withTest(
  andreaInput(['chest', 'back']),
  { ...andreaTest, pull: { variant: 'pullup', reps: 5 } },
  'male',
  22,
);
// The same without the pull-up test (pull = push - 1): the plan of the checks written before it.
const andreaNoPull = withTest(andreaInput(['chest', 'back']), andreaTest, 'male', 22);

const womanTest = test({
  push: { variant: 'wall', reps: 5 },
  chairStand: 9,
  bridge: 8,
  plank: { variant: 'knees', seconds: 15 },
});
const womanBase = makeInput({
  schedule: { ...base.schedule, days: [1, 4], minutes: 30 },
  equipment: { towel: true },
  bodyWeights: [{ date: '2026-10-11', kg: 60 }],
  profile: { ...base.profile, sex: 'female', heightCm: 165 },
});
const woman = withTest(womanBase, womanTest, 'female', 30);
const womanDb2 = withTest(
  {
    ...womanBase,
    equipment: { db: true, towel: true },
    equipmentConfig: { ...base.equipmentConfig, db: [2] },
  },
  womanTest,
  'female',
  30,
);

const girl = withTest(
  makeInput({
    equipment: { db: true, towel: true },
    equipmentConfig: { ...base.equipmentConfig, db: [2, 4, 6] },
    bodyWeights: [{ date: '2026-10-11', kg: 45 }],
    profile: { ...base.profile, sex: 'female', heightCm: 155 },
  }),
  // A good test: the cap under 14 must still hold level 1.
  test({
    push: { variant: 'knees', reps: 20 },
    chairStand: 20,
    bridge: 18,
    plank: { variant: 'floor', seconds: 50 },
  }),
  'female',
  13,
);

const boy = withTest(
  makeInput({
    equipment: { db: true, box: true, bar: true, towel: true },
    equipmentConfig: { ...base.equipmentConfig, db: [4, 6, 8, 10, 12, 14] },
    bodyWeights: [{ date: '2026-10-11', kg: 62 }],
    profile: { ...base.profile, heightCm: 172 },
  }),
  test({
    push: { variant: 'floor', reps: 12 },
    chairStand: 16,
    bridge: 12,
    plank: { variant: 'floor', seconds: 30 },
  }),
  'male',
  16,
);

const profiles: Profile[] = [
  { name: '1 Andrea (uomo, 22 anni)', input: andrea },
  { name: '2a Donna sedentaria, corpo libero', input: woman },
  { name: '2b Donna sedentaria, manubri 2 kg', input: womanDb2 },
  { name: '3 Ragazza di 13 anni', input: girl },
  { name: '4 Ragazzo di 16 anni, manubri', input: boy },
];

function firstWeek(input: EngineInput): LoadedSession[] {
  const loaded = computeLoads(buildPlan(input, catalog), input, catalog);
  return loaded.sessions.filter((s) => s.week === 0);
}

/** Sets x reps x kg as printed in the tables. */
function describeItem(item: LoadedItem): { amount: string; kg: number | null } {
  const p = item.prescription;
  if (p.type === 'weighted')
    return { amount: `${item.sets} x ${p.reps} x ${p.weight} kg`, kg: p.weight };
  if (p.type === 'reps') return { amount: `${item.sets} x ${p.reps}`, kg: null };
  return { amount: `${item.sets} x ${p.seconds} s`, kg: null };
}

const weeks = new Map(profiles.map((p) => [p.name, firstWeek(p.input)]));
const weekOf = (prefix: string): LoadedSession[] =>
  weeks.get(profiles.find((p) => p.name.startsWith(prefix))!.name) ?? [];

/** Weekly sets of the push and of the pull exercises of the plan (every template of the split once). */
function weeklyPushPull(input: EngineInput): { push: number; pull: number } {
  const plan = buildPlan(input, catalog);
  const totals = { push: 0, pull: 0 };
  for (const id of plan.split)
    for (const item of plan.templates[id]?.items ?? []) {
      const zone = balanceZone(catalog.byId.get(item.exerciseId)!);
      if (zone) totals[zone] += item.sets;
    }
  return totals;
}

describe('profili di prova (spec v2 §6.6)', () => {
  for (const { name, input } of profiles) {
    it(`${name}: le serie settimanali di tirata sono almeno quelle di spinta`, () => {
      // Regola di Andrea. Senza attrezzi vale comunque: il rematore con asciugamano non ne richiede.
      const { push, pull } = weeklyPushPull(input);
      expect(pull, `spinta ${push}`).toBeGreaterThanOrEqual(push);
      expect(pull).toBeGreaterThan(0);
    });

    it(`${name}: nella prima settimana caricata le serie di tirata sono almeno quelle di spinta`, () => {
      // Lo stesso vincolo sul risultato di computeLoads, non solo sul piano: esercizi tolti o sostituiti contano.
      const totals = { push: 0, pull: 0 };
      for (const s of weeks.get(name) ?? [])
        for (const item of s.items) {
          const zone = balanceZone(catalog.byId.get(item.exerciseId)!);
          if (zone) totals[zone] += item.sets;
        }
      expect(totals.pull, `spinta ${totals.push}`).toBeGreaterThanOrEqual(totals.push);
    });

    it(`${name}: ogni esercizio del piano ha la spiegazione vocale`, () => {
      const loaded = computeLoads(buildPlan(input, catalog), input, catalog);
      const missing = new Set(
        loaded.sessions
          .flatMap((s) => s.items.map((i) => i.exerciseId))
          .filter((id) => !cueFor(id, 'it')),
      );
      expect([...missing]).toEqual([]);
    });

    it(`${name}: prima settimana`, () => {
      const rows = (weeks.get(name) ?? []).flatMap((s) =>
        s.items.map((item) => ({
          sessione: `${s.id} ${s.template}`,
          esercizio: catalog.byId.get(item.exerciseId)?.name.it ?? item.exerciseId,
          'serie x rip x kg': describeItem(item).amount,
          'max range': item.reps.max,
        })),
      );
      console.log(
        `${name} | livelli ${JSON.stringify(input.profile.levels)} | ${input.schedule.days.length} giorni da ${input.schedule.minutes} min`,
      );
      console.table(rows);
      expect(rows.length).toBeGreaterThan(0);
    });

    it(`${name}: mai due varianti della stessa catena nella stessa sessione`, () => {
      const loaded = computeLoads(buildPlan(input, catalog), input, catalog);
      for (const s of loaded.sessions) {
        const chains = s.items.map((i) => chainKey(catalog.byId.get(i.exerciseId)!, catalog.byId));
        expect(
          new Set(chains).size,
          `${s.id}: ${s.items.map((i) => i.exerciseId).join(', ')}`,
        ).toBe(chains.length);
      }
    });

    it(`${name}: mai due esercizi con lo stesso schema di movimento nella stessa sessione`, () => {
      const loaded = computeLoads(buildPlan(input, catalog), input, catalog);
      for (const s of loaded.sessions) {
        const patterns = s.items.flatMap((i) => catalog.byId.get(i.exerciseId)!.patterns);
        expect(
          new Set(patterns).size,
          `${s.id}: ${s.items.map((i) => i.exerciseId).join(', ')}`,
        ).toBe(patterns.length);
      }
    });

    it(`${name}: nessuna ripetizione sopra range.max`, () => {
      for (const s of weeks.get(name) ?? [])
        for (const item of s.items) {
          const p = item.prescription;
          if (p.type === 'weighted' || p.type === 'reps')
            expect(p.reps, `${item.exerciseId} ${s.id}`).toBeLessThanOrEqual(item.reps.max);
        }
    });

    it(`${name}: serie settimanali entro ACSM per il livello`, () => {
      // ACSM Position Stand 2009 (Progression models in resistance training): principianti 1-3 serie
      // per esercizio (v2: L0 1-2, L1 2); da L2 fino a 4 serie. A settimana, per muscolo, non oltre
      // il massimo ottimale dell'obiettivo (`weeklySets`, scalato per i muscoli piccoli).
      const sessions = weeks.get(name) ?? [];
      for (const s of sessions)
        for (const item of s.items) {
          const exercise = catalog.byId.get(item.exerciseId)!;
          const level = input.profile.levels[zoneOf(exercise)];
          expect(item.sets, `${item.exerciseId} L${level}`).toBeGreaterThanOrEqual(1);
          expect(item.sets, `${item.exerciseId} L${level}`).toBeLessThanOrEqual(level <= 1 ? 2 : 4);
        }
      const volume = weeklyVolume({ sessions }, catalog);
      for (const [muscle, sets] of Object.entries(volume) as [
        Parameters<typeof optimalWeeklySets>[0],
        number,
      ][])
        expect(sets, muscle).toBeLessThanOrEqual(optimalWeeklySets(muscle, input.profile.goal)[1]);
    });
  }

  it('profilo 2: nessun esercizio oltre 2 kg e al massimo 5 esercizi da 1-2 serie', () => {
    for (const prefix of ['2a', '2b'])
      for (const s of weekOf(prefix)) {
        expect(s.items.length).toBeLessThanOrEqual(5);
        for (const item of s.items) {
          expect(item.sets).toBeGreaterThanOrEqual(1);
          expect(item.sets).toBeLessThanOrEqual(2);
          expect(describeItem(item).kg ?? 0).toBeLessThanOrEqual(2);
        }
      }
  });

  it('profilo 3: solo corpo libero e livelli al massimo 1', () => {
    const girlInput = profiles.find((p) => p.name.startsWith('3'))!.input;
    expect(Math.max(...Object.values(girlInput.profile.levels))).toBeLessThanOrEqual(1);
    for (const s of weekOf('3'))
      for (const item of s.items)
        expect(item.prescription.type, item.exerciseId).not.toBe('weighted');
  });

  it('profilo 4: nessuna serie coi pesi sotto 8 ripetizioni', () => {
    let weighted = 0;
    for (const s of weekOf('4'))
      for (const item of s.items) {
        const p = item.prescription;
        if (p.type !== 'weighted') continue;
        weighted++;
        expect(p.reps, item.exerciseId).toBeGreaterThanOrEqual(8);
      }
    expect(weighted).toBeGreaterThan(0);
  });

  it('profilo 4: le alzate laterali troppo pesanti sono sostituite o tolte, con avviso', () => {
    // Il manubrio più leggero (4 kg) non permette 8 ripetizioni: niente 1 ripetizione.
    const notices = weekOf('4').flatMap((s) => s.notices ?? []);
    const raise = notices.filter((n) => n.exerciseId === 'Side_Lateral_Raise');
    expect(raise.length).toBeGreaterThan(0);
    for (const n of raise) {
      expect(n.weight).toBe(4);
      expect(['replaced', 'dropped']).toContain(n.kind);
    }
    for (const s of weekOf('4'))
      expect(s.items.map((i) => i.exerciseId)).not.toContain('Side_Lateral_Raise');
  });

  it('profilo 2: mai meno del minimo del range (né 15 s nelle tenute)', () => {
    for (const prefix of ['2a', '2b'])
      for (const s of weekOf(prefix))
        for (const item of s.items) {
          const p = item.prescription;
          if (p.type === 'timed')
            expect(p.seconds, item.exerciseId).toBeGreaterThanOrEqual(TIMED_MIN_SECONDS);
          else expect(p.reps, item.exerciseId).toBeGreaterThanOrEqual(item.reps.min);
        }
  });

  it('nessun profilo scende sotto il minimo del range sulla variante più facile della catena', () => {
    for (const { name } of profiles)
      for (const s of weeks.get(name) ?? [])
        for (const item of s.items) {
          const p = item.prescription;
          const easiest = !catalog.byId.has(
            catalog.byId.get(item.exerciseId)?.progression?.easier ?? '',
          );
          if (p.type === 'weighted' || (p.type === 'reps' && easiest))
            expect(p.reps, `${name} ${item.exerciseId}`).toBeGreaterThanOrEqual(item.reps.min);
        }
  });

  it('nessun profilo scende sotto il minimo del range, su nessuna variante', () => {
    for (const { name } of profiles)
      for (const s of weeks.get(name) ?? [])
        for (const item of s.items) {
          const p = item.prescription;
          if (p.type === 'weighted' || p.type === 'reps')
            expect(p.reps, `${name} ${item.exerciseId} ${s.id}`).toBeGreaterThanOrEqual(
              item.reps.min,
            );
        }
  });

  it('profilo 1: il rematore inverso sotto il minimo si toglie se il rematore con asciugamano è già nella sessione (rete di sicurezza)', () => {
    // Il piano non mette più due varianti della stessa catena nella stessa sessione: la sessione è forzata a mano.
    const plan = buildPlan(andreaNoPull, catalog);
    const towel = plan.sessions
      .flatMap((s) => s.items)
      .find((i) => i.exerciseId === 'Towel_Row' || i.pattern === 'pull_horizontal')!;
    const sessions = plan.sessions.map((s, n) =>
      n === 0
        ? {
            ...s,
            items: [
              { ...towel, exerciseId: 'Towel_Row' },
              { ...towel, exerciseId: 'Inverted_Row' },
            ],
          }
        : s,
    );
    const first = computeLoads({ ...plan, sessions }, andreaNoPull, catalog).sessions[0]!;
    expect(first.notices).toContainEqual({
      kind: 'covered',
      exerciseId: 'Inverted_Row',
      replacedBy: 'Towel_Row',
    });
    expect(first.items.map((i) => i.exerciseId)).not.toContain('Inverted_Row');
  });

  it('profilo 1: la tirata misurata nel test (5 trazioni) dà il rematore inverso nel range, non un rematore con manubrio da 3 kg', () => {
    const items = weekOf('1').flatMap((s) => s.items);
    const rows = items.filter((i) => i.exerciseId === 'Inverted_Row');
    expect(rows.length).toBeGreaterThan(0);
    for (const item of rows) {
      expect(item.prescription.type).toBe('reps');
      const reps = item.prescription.type === 'reps' ? item.prescription.reps : 0;
      expect(reps).toBeGreaterThanOrEqual(item.reps.min);
      expect(reps).toBeLessThanOrEqual(item.reps.max);
    }
    // Chin-up e trazioni solo se la stima arriva al minimo del range (qui no: 5 trazioni, RIR 3).
    expect(items.map((i) => i.exerciseId)).not.toContain('Pullups');
    expect(items.map((i) => i.exerciseId)).not.toContain('Chin-Up');
  });

  it('profilo 1: ogni sessione ha una tirata (Superman non occupa lo schema della tirata)', () => {
    for (const s of weekOf('1'))
      expect(
        s.items.some((i) => zoneOf(catalog.byId.get(i.exerciseId)!) === 'pull'),
        s.id,
      ).toBe(true);
  });

  it('profilo 1: lo stacco rumeno con i manubri di Andrea parte dal minimo del range, non sotto', () => {
    const rdl = firstWeek(andreaNoPull).flatMap((s) =>
      s.items.filter((i) => i.exerciseId === 'Stiff-Legged_Dumbbell_Deadlift'),
    );
    expect(rdl.length).toBeGreaterThan(0);
    for (const item of rdl) {
      expect(item.reps.min).toBe(6);
      expect(item.prescription).toMatchObject({ type: 'weighted', weight: 3, reps: item.reps.min });
    }
  });
});

describe('ribilanciamento tirata/spinta dopo i carichi', () => {
  it('le sessioni già fatte o passate tengono le serie bilanciate con cui erano mostrate', () => {
    const week = computeLoads(buildPlan(andrea, catalog), andrea, catalog).sessions.filter(
      (s) => s.week === 0,
    );
    const first = week[0]!;
    // One more push set in the first session: balancing would take it back.
    const push = first.items.findIndex((i) => zoneOf(catalog.byId.get(i.exerciseId)!) === 'push');
    expect(push).toBeGreaterThanOrEqual(0);
    const bumped = week.map((s) =>
      s === first
        ? { ...s, items: s.items.map((i, n) => (n === push ? { ...i, sets: i.sets + 1 } : i)) }
        : s,
    );
    const sets = (sessions: LoadedSession[]) => sessions[0]!.items[push]!.sets;
    const free = balanceLoadedWeeks(bumped, andrea, catalog);
    expect(sets(free)).toBeLessThan(sets(bumped));
    const doneFirst = balanceLoadedWeeks(
      bumped,
      { ...andrea, done: { [first.id]: true } },
      catalog,
    );
    // Frozen, it keeps the balanced sets it was shown with (not the sets from before the balance)…
    expect(sets(doneFirst)).toBe(sets(free));
    const later = balanceLoadedWeeks(bumped, { ...andrea, today: week[1]!.id }, catalog);
    expect(sets(later)).toBe(sets(free));
    // …and the other sessions are balanced around it, without changing it.
    const total = (sessions: LoadedSession[]) =>
      sessions.flatMap((s) => s.items).reduce((sum, i) => sum + i.sets, 0);
    expect(total(doneFirst)).toBe(total(free));
  });

  it("confronta la data (non l'id) e non tocca una sessione con serie registrate", () => {
    const week = computeLoads(buildPlan(andrea, catalog), andrea, catalog).sessions.filter(
      (s) => s.week === 0,
    );
    const first = week[0]!;
    const push = first.items.findIndex((i) => zoneOf(catalog.byId.get(i.exerciseId)!) === 'push');
    const bump = (s: LoadedSession): LoadedSession => ({
      ...s,
      items: s.items.map((i, n) => (n === push ? { ...i, sets: i.sets + 1 } : i)),
    });
    const sets = (sessions: LoadedSession[]) => sessions[0]!.items[push]!.sets;
    const today = week[1]!.id;
    // The id is before today but the session was shifted to a later date: it is still to do.
    const shifted = [bump({ ...first, date: week.at(-1)!.date }), ...week.slice(1)];
    const free = balanceLoadedWeeks(shifted, { ...andrea, today }, catalog);
    expect(sets(free)).toBeLessThan(sets(shifted));
    // The opposite: a later id shifted to a date before today is gone by.
    const gone = [bump({ ...first, id: '2099-01-01', date: '2026-01-01' }), ...week.slice(1)];
    expect(sets(balanceLoadedWeeks(gone, { ...andrea, today }, catalog))).toBe(
      sets(balanceLoadedWeeks(gone, andrea, catalog)),
    );
    // A session with something logged (an override) is the one running: frozen.
    const bumped = [bump(first), ...week.slice(1)];
    const logged = {
      ...andrea,
      overrides: { [overrideKey(first.items[0]!.exerciseId, first.id)]: { reps: 5 } },
    };
    expect(sets(balanceLoadedWeeks(bumped, logged, catalog))).toBe(
      sets(balanceLoadedWeeks(bumped, andrea, catalog)),
    );
  });
});

import { describe, expect, it } from 'vitest';

import {
  chainKey,
  exercisePhotoUrl,
  EXERCISES,
  getExercise,
  requireExercise,
  zoneOf,
} from './exercises';
import { hasPhoto } from './holdPhotos';
import { ExerciseSchema, MUSCLE_IDS, PATTERN_IDS } from './schema';

describe('exercise catalog', () => {
  it('loads and validates the whole dataset', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(146);
  });

  it('has unique ids', () => {
    const ids = EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('covers every muscle with at least one primary exercise', () => {
    for (const muscle of MUSCLE_IDS) {
      expect(
        EXERCISES.some((e) => e.primary.includes(muscle)),
        muscle,
      ).toBe(true);
    }
  });

  it('has at least one equipment-free or regular exercise for every pattern', () => {
    for (const pattern of PATTERN_IDS) {
      expect(
        EXERCISES.some((e) => e.patterns.includes(pattern)),
        pattern,
      ).toBe(true);
    }
  });

  it('does not tag a lower-back extension as a pull pattern', () => {
    // Superman was pull_horizontal in v1: it occupied the pull pattern of a session without pulling.
    expect(getExercise('Superman')?.patterns).toEqual(['hinge']);
    for (const e of EXERCISES.filter((x) => x.primary.includes('lower_back')))
      expect(
        e.patterns.some((p) => p.startsWith('pull_')),
        e.id,
      ).toBe(false);
  });

  it('names both implements whenever implement-specific names are given', () => {
    for (const e of EXERCISES.filter((x) => x.implementNames)) {
      const implementsUsed = new Set(e.equipment.flat());
      expect(implementsUsed.has('db') && implementsUsed.has('kb'), e.id).toBe(true);
      expect(Object.keys(e.implementNames ?? {}).sort(), e.id).toEqual(['db', 'kb']);
      expect(e.photoImplement, e.id).toBeDefined();
    }
  });

  it('has an Italian name and technique, step for step, for every exercise', () => {
    for (const e of EXERCISES) {
      expect(e.name.it.trim(), e.id).not.toBe('');
      expect(e.instructions.it.length, e.id).toBe(e.instructions.en.length);
      expect(Object.keys(e.name), e.id).not.toContain('ru');
      expect(Object.keys(e.instructions), e.id).not.toContain('ru');
    }
  });

  it('looks exercises up by id', () => {
    expect(getExercise('Goblet_Squat')?.name.en).toBe('Goblet Squat');
    expect(getExercise('nope')).toBeUndefined();
    expect(requireExercise('Plank').type).toBe('timed');
    expect(() => requireExercise('nope')).toThrow(/Unknown exercise/);
  });

  it('builds photo URLs under the public base path', () => {
    expect(exercisePhotoUrl('Plank', 0, '/')).toBe('/exercises/Plank/0.webp');
    expect(exercisePhotoUrl('Plank', 1, '/tanafit/')).toBe('/tanafit/exercises/Plank/1.webp');
  });
});

describe('partner exercises', () => {
  it('marks the exercises that need another person', () => {
    expect(requireExercise('Hyperextensions_With_No_Hyperextension_Bench').partner).toBe(
      'required',
    );
    expect(requireExercise('Russian_Twist').partner).toBe('optional');
  });

  it('mentions a partner in the English steps only when partner is set', () => {
    const exceptions: Record<string, string> = {}; // id -> reason
    const offenders = EXERCISES.filter(
      (e) =>
        !e.partner &&
        !(e.id in exceptions) &&
        /partner|spotter|someone|helper/i.test(e.instructions.en.join(' ')),
    ).map((e) => e.id);
    expect(offenders).toEqual([]);
  });
});

describe('progression chains', () => {
  it('points to existing exercises and is reciprocal', () => {
    for (const e of EXERCISES) {
      if (e.progression?.harder) {
        expect(getExercise(e.progression.harder), e.id).toBeDefined();
        expect(requireExercise(e.progression.harder).progression?.easier, e.id).toBe(e.id);
      }
      if (e.progression?.easier) {
        expect(getExercise(e.progression.easier), e.id).toBeDefined();
        expect(requireExercise(e.progression.easier).progression?.harder, e.id).toBe(e.id);
      }
    }
  });
});

describe('pull chain', () => {
  it('goes Towel_Row, Inverted_Row, Chin-Up, Pullups', () => {
    const chain = ['Towel_Row', 'Inverted_Row', 'Chin-Up', 'Pullups'];
    chain.forEach((id, i) => {
      const progression = requireExercise(id).progression;
      expect(progression?.easier, id).toBe(chain[i - 1]);
      expect(progression?.harder, id).toBe(chain[i + 1]);
    });
  });
});

describe('level-0 exercises', () => {
  const photos = Object.keys(import.meta.glob('../../public/exercises/*/*.webp'));
  const ids = ['Wall_Push-Up', 'Knee_Push-Up', 'Chair_Sit_To_Stand', 'Knee_Plank', 'Towel_Row'];

  it('exist with Italian text and both photos (Towel_Row has none: its explanation only)', () => {
    for (const id of ids) {
      const e = requireExercise(id);
      expect(e.name.it.trim(), id).not.toBe('');
      expect(e.instructions.it.length, id).toBe(e.instructions.en.length);
      for (const frame of [0, 1] as const) {
        const file = `../../public/exercises/${id}/${frame}.webp`;
        if (hasPhoto(id)) expect(photos, `${id} ${frame}`).toContain(file);
        else expect(photos, `${id} ${frame}`).not.toContain(file);
      }
    }
  });
});

describe('zoneOf', () => {
  it('maps the first pattern to a zone', () => {
    expect(zoneOf(requireExercise('Pushups'))).toBe('push');
    expect(zoneOf(requireExercise('Pullups'))).toBe('pull');
    expect(zoneOf(requireExercise('Bodyweight_Squat'))).toBe('legs');
    expect(zoneOf(requireExercise('Butt_Lift_Bridge'))).toBe('posterior');
    expect(zoneOf(requireExercise('Plank'))).toBe('core');
  });
});

describe('exercise schema', () => {
  const valid = {
    id: 'Test_Curl',
    name: { en: 'Test Curl', it: 'Curl di prova' },
    patterns: ['biceps'],
    equipment: [['db']],
    type: 'weighted',
    loadMode: 'pair',
    baseline: 0.16,
    unilateral: false,
    compound: false,
    primary: ['biceps'],
    secondary: ['forearms'],
    level: 'beginner',
    instructions: { en: ['Curl the weights.'], it: ['Fai il curl con i pesi.'] },
  };

  it('accepts a well-formed record', () => {
    expect(ExerciseSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ['a weighted exercise without a load mode', { loadMode: undefined }],
    ['a load mode on a bodyweight exercise', { type: 'reps' }],
    ['an unknown muscle', { primary: ['wings'] }],
    ['an unknown pattern', { patterns: ['jump'] }],
    ['an unknown equipment id', { equipment: [['trampoline']] }],
    ['a muscle listed as both primary and secondary', { secondary: ['biceps'] }],
    ['a missing Italian name', { name: { en: 'Test Curl' } }],
    ['missing Italian instructions', { instructions: { en: ['Curl.'] } }],
    ['empty instructions', { instructions: { en: [], it: [] } }],
    ['an id with spaces', { id: 'Test Curl' }],
    ['a non-positive baseline', { baseline: 0 }],
    ['an inverted rep range', { repRange: { target: 10, min: 12, max: 8 } }],
    ['an unknown field', { calories: 100 }],
  ])('rejects %s', (_label, patch) => {
    expect(ExerciseSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });
});

describe('chainKey', () => {
  it('is the easiest member of the progression chain, the same for every member', () => {
    const push = [
      'Wall_Push-Up',
      'Incline_Push-Up',
      'Knee_Push-Up',
      'Pushups',
      'Push-Ups_With_Feet_Elevated',
    ];
    const keys = push.map((id) => chainKey(requireExercise(id)));
    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).toBe('Wall_Push-Up');
    expect(chainKey(requireExercise('Pullups'))).toBe(chainKey(requireExercise('Towel_Row')));
  });

  it('is the exercise itself when it has no links, and never merges unlinked exercises', () => {
    const alone = EXERCISES.find((e) => !e.progression?.easier && !e.progression?.harder);
    expect(alone).toBeDefined();
    expect(chainKey(alone!)).toBe(alone!.id);
    expect(chainKey(requireExercise('Goblet_Squat'))).not.toBe(
      chainKey(requireExercise('Pushups')),
    );
  });
});

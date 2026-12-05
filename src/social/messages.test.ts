import { describe, expect, it } from 'vitest';

import {
  type MessageKind,
  pickVariant,
  renderMessage,
  VARIANTS,
  weeklyKind,
  workoutContext,
} from './messages';

const KINDS = Object.keys(VARIANTS) as MessageKind[];
const KNOWN = [
  'nome',
  'partner',
  'cosa',
  'giorno',
  'ora',
  'minuti',
  'kcal',
  'fatica',
  'conteggio',
  'km',
];
const FULL = {
  name: 'Anna',
  partner: 'Luca',
  what: 'gambe',
  day: 'domani',
  time: '18:30',
  minutes: 45,
  kcal: 300,
  rpe: 7,
  count: 3,
  km: 5.5,
};

describe('variants file', () => {
  it('has 25 variants for each of the 7 usual kinds and 10 for the pair workout', () => {
    expect(KINDS).toHaveLength(8);
    for (const kind of KINDS) expect(VARIANTS[kind]).toHaveLength(kind === 'pair' ? 10 : 25);
  });

  it('names both people in every pair variant, with the minutes', () => {
    for (const text of VARIANTS.pair) {
      expect(text).toContain('{partner}');
      expect(text).toContain('{minuti}');
      const out = renderMessage(text, { name: 'Andrea', partner: 'Giulia', minutes: 44 });
      expect(out).toMatch(/Andrea/);
      expect(out).toMatch(/Giulia/);
      expect(out).toMatch(/44/);
    }
  });

  it('uses only known placeholders, balanced optional parts, third person', () => {
    for (const kind of KINDS) {
      for (const text of VARIANTS[kind]) {
        for (const [, key] of text.matchAll(/\{(\w+)\}/g)) expect(KNOWN).toContain(key);
        expect(text.split('[[').length).toBe(text.split(']]').length);
        expect(text).toContain('{nome}');
        expect(text).not.toMatch(/\b(mi|me|io|noi)\b|trascinatemi/i);
      }
    }
  });

  it('renders every variant cleanly with and without optional data', () => {
    for (const kind of KINDS) {
      for (const text of VARIANTS[kind]) {
        for (const ctx of [FULL, { name: 'Anna' }]) {
          expect(renderMessage(text, ctx)).not.toMatch(/\bnull\b|undefined|NaN|[{}[\]]/);
        }
      }
    }
  });
});

describe('weeklyKind', () => {
  it('maps the count to a tone', () => {
    expect(weeklyKind(0)).toBe('weeklyZero');
    expect(weeklyKind(1)).toBe('weeklyLow');
    expect(weeklyKind(2)).toBe('weeklyLow');
    expect(weeklyKind(3)).toBe('weeklyMid');
    expect(weeklyKind(4)).toBe('weeklyMid');
    expect(weeklyKind(6)).toBe('weeklyHigh');
  });
});

describe('pickVariant', () => {
  it('never returns one of the last five used', () => {
    const recent = [0, 1, 2, 3, 4];
    for (let i = 0; i < 200; i++) {
      expect(recent).not.toContain(pickVariant('start', recent, Math.random));
    }
  });

  it('only looks at the last five and stays in range at the extremes', () => {
    const recent = [20, 0, 1, 2, 3, 4];
    for (const r of [0, 0.999999]) {
      const index = pickVariant('finish', recent, () => r);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(25);
      expect(recent.slice(-5)).not.toContain(index);
    }
  });
});

describe('renderMessage', () => {
  it('fills the placeholders', () => {
    expect(renderMessage('{nome}: {minuti} min, {km} km, fatica {fatica}[[, {cosa}]]', FULL)).toBe(
      'Anna: 45 min, 5,5 km, fatica 7, gambe',
    );
  });

  it('drops the optional part whose value is missing', () => {
    const text = '{nome} è uscito dopo {minuti} minuti[[ e {kcal} kcal]]!';
    expect(renderMessage(text, { name: 'Anna', minutes: 30, kcal: null })).toBe(
      'Anna è uscito dopo 30 minuti!',
    );
    expect(renderMessage(text, { name: 'Anna', minutes: 30, kcal: Number.NaN })).toBe(
      'Anna è uscito dopo 30 minuti!',
    );
    expect(renderMessage(text, { name: 'Anna', minutes: 30, kcal: 250 })).toBe(
      'Anna è uscito dopo 30 minuti e 250 kcal!',
    );
  });
});

describe('workoutContext', () => {
  it('keeps unknown kcal and effort as null', () => {
    const ctx = workoutContext({
      id: 'c:1',
      kind: 'cardio',
      date: '2026-12-01',
      startedAt: 1,
      minutes: 20,
      activity: 'run',
      rpe: null,
      kcal: null,
      label: 'corsa',
    });
    expect(ctx).toEqual({ what: 'corsa', minutes: 20, kcal: null, rpe: null });
  });
});

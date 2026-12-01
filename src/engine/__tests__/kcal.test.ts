import { describe, expect, it } from 'vitest';

import { estimateKcal, intensityFromRpe, MET } from '../kcal';

describe('estimateKcal', () => {
  it('computes MET × kg × hours, rounded', () => {
    expect(estimateKcal(8, 70, 30)).toBe(280);
  });

  it('returns null without a usable weight or duration', () => {
    expect(estimateKcal(8, null, 30)).toBeNull();
    expect(estimateKcal(8, 0, 30)).toBeNull();
    expect(estimateKcal(8, 70, 0)).toBeNull();
  });
});

describe('intensityFromRpe', () => {
  it('buckets RPE 1-4 / 5-7 / 8-10', () => {
    expect(intensityFromRpe(4)).toBe('light');
    expect(intensityFromRpe(5)).toBe('moderate');
    expect(intensityFromRpe(7)).toBe('moderate');
    expect(intensityFromRpe(8)).toBe('vigorous');
  });
});

describe('MET', () => {
  it('has only values above 1, growing with intensity', () => {
    const rows = [MET.strength, ...Object.values(MET.cardio)];
    for (const r of rows) {
      expect(r.light).toBeGreaterThan(1);
      expect(r.moderate).toBeGreaterThan(r.light);
      expect(r.vigorous).toBeGreaterThan(r.moderate);
    }
  });
});

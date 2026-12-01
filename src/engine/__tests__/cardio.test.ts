import { describe, expect, it } from 'vitest';

import { pace } from '../cardio';

describe('pace', () => {
  it('gives min/km and km/h', () => {
    expect(pace(30, 5)).toEqual({ minPerKm: '6:00', kmh: 10 });
    expect(pace(32, 5)).toEqual({ minPerKm: '6:24', kmh: 9.4 });
  });

  it('is null without a distance or time', () => {
    expect(pace(30, 0)).toBeNull();
    expect(pace(0, 5)).toBeNull();
  });
});

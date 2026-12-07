import { describe, expect, it } from 'vitest';

import { elapsedMinutes } from './elapsedMinutes';

const MIN = 60_000;

describe('elapsedMinutes', () => {
  it('counts the real time from the start', () => {
    expect(elapsedMinutes(0, 12 * MIN, 45)).toBe(12);
  });
  it('never goes past the planned length', () => {
    expect(elapsedMinutes(0, 10 * 60 * MIN, 45)).toBe(45);
  });
  it('counts at least one minute', () => {
    expect(elapsedMinutes(0, 10_000, 45)).toBe(1);
  });
});

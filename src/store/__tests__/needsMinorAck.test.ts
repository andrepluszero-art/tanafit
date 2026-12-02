import { describe, expect, it } from 'vitest';

import { needsMinorAck } from '../selectors';

const at = (age: number | null, minorAck: string | null) => ({ profile: { age }, minorAck });

describe('needsMinorAck', () => {
  it('asks for the parent under 14 until confirmed', () => {
    expect(needsMinorAck(at(12, null))).toBe(true);
    expect(needsMinorAck(at(12, '2026-12-02'))).toBe(false);
  });

  it('is not needed from 14 or without an age', () => {
    expect(needsMinorAck(at(14, null))).toBe(false);
    expect(needsMinorAck(at(null, null))).toBe(false);
  });
});

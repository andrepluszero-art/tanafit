import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildPlan, computeLoads, guidedSeconds } from '@/engine';
import { catalog, makeInput } from '@/engine/__tests__/helpers';

import { useCoolDownPlan } from './useCoolDownPlan';

const input = makeInput();
const session = computeLoads(buildPlan(input, catalog), input, catalog).sessions[0]!;

describe('useCoolDownPlan', () => {
  it('the minutes are those of the steps actually planned, rounded up', () => {
    const { result } = renderHook(() => useCoolDownPlan(session));
    expect(result.current.steps.length).toBeGreaterThan(0);
    expect(result.current.minutes).toBe(Math.ceil(guidedSeconds(result.current.steps) / 60));
  });
});

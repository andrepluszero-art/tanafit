import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildCoolDown, buildPlan, computeLoads, guidedSeconds, mergeSessions } from '@/engine';
import { catalog, makeInput } from '@/engine/__tests__/helpers';
import { CATALOG } from '@/store';

import { useCoolDownPlan } from './useCoolDownPlan';

const input = makeInput();
const session = computeLoads(buildPlan(input, catalog), input, catalog).sessions[0]!;

describe('useCoolDownPlan', () => {
  it('the minutes are those of the steps actually planned, rounded up', () => {
    const { result } = renderHook(() => useCoolDownPlan(session));
    expect(result.current.steps.length).toBeGreaterThan(0);
    expect(result.current.minutes).toBe(Math.ceil(guidedSeconds(result.current.steps) / 60));
  });

  it('in a pair the stretches and the minutes are those of both sessions', () => {
    const partner = {
      ...session,
      items: session.items.map((i) => ({ ...i, exerciseId: 'Bodyweight_Squat', sets: 6 })),
    };
    const { result } = renderHook(() => useCoolDownPlan(session, partner));
    expect(result.current.steps).toEqual(buildCoolDown(mergeSessions(session, partner), CATALOG));
    expect(result.current.steps).not.toEqual(buildCoolDown(session, CATALOG));
    expect(result.current.minutes).toBe(Math.ceil(guidedSeconds(result.current.steps) / 60));
  });
});

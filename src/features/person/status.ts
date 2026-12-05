import { canPlan } from '@/engine';
import { type AppState, needsMinorAck } from '@/store';

/**
 * Where the partner stands with the first launch: `incomplete` (age, parent's confirmation, safety
 * questions or test still to do), `safetyBlocked` (a "yes" to the safety questions: no pair
 * sessions) or `ready`.
 */
export type PartnerStatus = 'incomplete' | 'safetyBlocked' | 'ready';

export function partnerStatus(state: AppState): PartnerStatus {
  const plan = canPlan(state);
  if (plan === 'safetyBlocked') return 'safetyBlocked';
  if (plan !== 'ok' || needsMinorAck(state) || state.fitnessTest === null) return 'incomplete';
  return 'ready';
}

/** The weekdays the owner trains: the days a couple session can fall on. */
export function ownerTrainingDays(state: AppState): number[] {
  const days =
    state.planMode === 'custom' ? state.customPlan.map((day) => day.weekday) : state.schedule.days;
  return [...new Set(days)].sort((a, b) => a - b);
}

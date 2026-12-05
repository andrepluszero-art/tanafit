import type { EquipmentId } from '@/data';
import {
  addDays,
  type CustomDay,
  type EquipmentConfig,
  type FocusGroup,
  type IsoDate,
  levelsAt,
  levelsFromTest,
  type Profile,
  type Schedule,
  type Sex,
  type Zone,
  type ZoneLevel,
} from '@/engine';

import type { AppState } from '../schema';
import type { Patch, Snapshot } from '../types';

/** Limits of the global load scale. */
export const LOAD_SCALE = { min: 0.4, max: 1.3, step: 0.05 } as const;

/** Limits of the session length slider, in minutes. */
export const SESSION_MINUTES = { min: 20, max: 120, step: 5 } as const;

/** Plan lengths the user can choose from, in weeks. */
export const PLAN_WEEKS = [4, 6, 8, 12] as const;

/**
 * Changes that tell us about the user (as opposed to moving the plan around)
 * end the sample mode: from then on the profile is treated as their own.
 */
function personal(state: AppState, changes: Partial<AppState>): Patch {
  return { state: { ...state, ...changes, setupDone: true } };
}

export function setProfile({ state }: Snapshot, changes: Partial<Profile>): Patch {
  return personal(state, { profile: { ...state.profile, ...changes } });
}

/**
 * Changes the sex. The thresholds of the initial test depend on it, so the levels are recomputed from
 * the saved test results with the new sex; a zone that had already risen above what the test gave
 * (by progression) keeps the higher level. Like a level-up, the new levels start the day after:
 * sessions already planned stay as they are.
 */
export function setSex({ state }: Snapshot, sex: Sex, today: IsoDate): Patch {
  const { profile, fitnessTest } = state;
  if (sex === profile.sex) return {};
  const changed = { ...profile, sex };
  if (fitnessTest === null) return personal(state, { profile: changed });

  const current = levelsAt(profile, '9999-12-31');
  const before = levelsFromTest(fitnessTest, profile.sex, profile.age);
  const after = levelsFromTest(fitnessTest, sex, profile.age);
  const levels = Object.fromEntries(
    (Object.keys(after) as Zone[]).map((zone) => [
      zone,
      current[zone] > before[zone] ? Math.max(current[zone], after[zone]) : after[zone],
    ]),
  ) as Record<Zone, ZoneLevel>;
  if ((Object.keys(levels) as Zone[]).every((zone) => levels[zone] === current[zone]))
    return personal(state, { profile: changed });
  const levelHistory = [...(profile.levelHistory ?? []), { from: addDays(today, 1), levels }];
  return personal(state, { profile: { ...changed, levelHistory } });
}

/**
 * Sets today's body weight. The sample weight is dropped the first time the
 * user enters their own.
 */
export function setBodyWeight({ state }: Snapshot, kg: number, today: IsoDate): Patch {
  const kept = state.setupDone ? state.bodyWeights.filter((entry) => entry.date !== today) : [];
  return personal(state, { bodyWeights: [...kept, { date: today, kg }] });
}

function clampScale(value: number): number {
  const clamped = Math.min(LOAD_SCALE.max, Math.max(LOAD_SCALE.min, value));
  return Math.round(clamped * 100) / 100;
}

export function setLoadScale({ state }: Snapshot, value: number): Patch {
  return personal(state, { loadScale: clampScale(value) });
}

export function nudgeLoadScale({ state }: Snapshot, delta: number): Patch {
  return personal(state, { loadScale: clampScale(state.loadScale + delta) });
}

export function toggleTrainingDay({ state }: Snapshot, day: number): Patch {
  const days = state.schedule.days.includes(day)
    ? state.schedule.days.filter((d) => d !== day)
    : [...state.schedule.days, day].sort((a, b) => a - b);
  // Days trained together are always among the owner's training days.
  const partner = state.partner && {
    ...state.partner,
    pairDays: state.partner.pairDays.filter((d) => days.includes(d)),
  };
  return personal(state, { schedule: { ...state.schedule, days }, ...(partner && { partner }) });
}

export function setSessionMinutes({ state }: Snapshot, minutes: number): Patch {
  return personal(state, { schedule: { ...state.schedule, minutes } });
}

export function setFocus({ state }: Snapshot, focus: FocusGroup[]): Patch {
  return personal(state, { focus });
}

/** Start date, length and deload only move the plan; they do not end the sample mode. */
export function setPlanShape(
  { state }: Snapshot,
  changes: Partial<Pick<Schedule, 'start' | 'weeks' | 'deload'>>,
): Patch {
  return { state: { ...state, schedule: { ...state.schedule, ...changes } } };
}

export function toggleEquipment({ state }: Snapshot, id: EquipmentId): Patch {
  return personal(state, { equipment: { ...state.equipment, [id]: !state.equipment[id] } });
}

export function setEquipmentConfig({ state }: Snapshot, changes: Partial<EquipmentConfig>): Patch {
  return personal(state, { equipmentConfig: { ...state.equipmentConfig, ...changes } });
}

/**
 * Returns to the automatic calculation: drops manual edits and ratings,
 * replaced exercises and capacities carried over from earlier blocks, and
 * resets the load scale. Finished sessions and their history stay.
 */
export function resetAdjustments({ state }: Snapshot): Patch {
  return { state: { ...state, overrides: {}, swaps: {}, carried: {}, loadScale: 1 } };
}

export function setPlanMode({ state }: Snapshot, planMode: AppState['planMode']): Patch {
  // Days trained together are always among the owner's training days of the new mode.
  const days = planMode === 'custom' ? state.customPlan.map((d) => d.weekday) : state.schedule.days;
  const partner = state.partner && {
    ...state.partner,
    pairDays: state.partner.pairDays.filter((d) => days.includes(d)),
  };
  return { state: { ...state, planMode, ...(partner && { partner }) } };
}

/** Adds a personal day or replaces the one of the same weekday. */
export function saveCustomDay({ state }: Snapshot, day: CustomDay): Patch {
  const others = state.customPlan.filter((d) => d.weekday !== day.weekday);
  return {
    state: { ...state, customPlan: [...others, day].sort((a, b) => a.weekday - b.weekday) },
  };
}

export function deleteCustomDay({ state }: Snapshot, weekday: number): Patch {
  const partner = state.partner && {
    ...state.partner,
    pairDays: state.partner.pairDays.filter((d) => d !== weekday),
  };
  return {
    state: {
      ...state,
      customPlan: state.customPlan.filter((d) => d.weekday !== weekday),
      ...(partner && { partner }),
    },
  };
}

/** Remembers when the last backup file was saved or shared. */
export function markBackedUp({ state }: Snapshot, now: number): Patch {
  return { state: { ...state, lastBackupAt: now } };
}

/** Turns the spoken guide of the workout on or off. */
export function setVoice({ state }: Snapshot, voice: boolean): Patch {
  return { state: { ...state, voice } };
}

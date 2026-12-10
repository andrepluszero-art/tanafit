import { zoneOf, zoneOfPattern } from '@/data';
import type { PatternId } from '@/data/schema';

import { isTeen, TIMED_MIN_SECONDS } from './constants';
import { hasEquipment } from './equipment';
import { levelsAt } from './fitnessTest';
import { buildPlan, LEVEL_CHAIN, repRange } from './plan';
import type {
  Catalog,
  EngineInput,
  Goal,
  HistoryEntry,
  IsoDate,
  LevelEntry,
  OwnedEquipment,
  Zone,
  ZoneLevel,
} from './types';

const DIFFICULTY = { beginner: 0, intermediate: 1, expert: 2 } as const;
// stima (spec v2 §6.3): sessions in a row at the range minimum that raise a zone by one level;
// 3 for 14-17 year olds, like the "3 per 3" of the loads (spec v2 §6.7, stima).
const SESSIONS_FOR_LEVEL_UP = 2;
const SESSIONS_FOR_LEVEL_UP_TEEN = 3;

type Person = {
  /** Levels at the start; `levelHistory` holds the later ones. */
  levels: Record<Zone, ZoneLevel>;
  levelHistory?: LevelEntry[];
  age: EngineInput['profile']['age'];
  goal: Goal;
  equipment: OwnedEquipment;
};

/**
 * The exercises whose completion raises a zone from `level`: for levels 0-1
 * the chain exercise of that level (or, if none is doable, the doable beginner
 * exercises of the zone), from level 2 the hardest exercises that
 * can be done with the owned equipment (spec v2 §6.3).
 */
function hardest(zone: Zone, level: ZoneLevel, person: Person, catalog: Catalog): string[] {
  const doable = catalog.list.filter(
    (e) => zoneOf(e) === zone && e.partner !== 'required' && hasEquipment(e, person.equipment),
  );
  if (level <= 1) {
    const chain = Object.entries(LEVEL_CHAIN)
      .filter(([pattern]) => zoneOfPattern(pattern as PatternId) === zone)
      .map(([, ids]) => ids?.[level]);
    const onChain = doable.filter((e) => chain.includes(e.id));
    // Nobody can do the chain exercise (e.g. no towel): the beginner exercises of the zone
    // that are doable take its place, otherwise the zone would stay stuck at this level.
    const pool = onChain.length > 0 ? onChain : doable.filter((e) => e.level === 'beginner');
    return pool.map((e) => e.id);
  }
  const top = Math.max(...doable.map((e) => DIFFICULTY[e.level]));
  return doable.filter((e) => DIFFICULTY[e.level] === top).map((e) => e.id);
}

/** The date from which each zone has its current level: only sessions after it count for the next one. */
function changedSince(person: Person): Partial<Record<Zone, IsoDate>> {
  const since: Partial<Record<Zone, IsoDate>> = {};
  let before = person.levels;
  for (const entry of [...(person.levelHistory ?? [])].sort((a, b) => (a.from < b.from ? -1 : 1))) {
    for (const zone of Object.keys(before) as Zone[])
      if (entry.levels[zone] !== before[zone]) since[zone] = entry.from;
    before = entry.levels;
  }
  return since;
}

/**
 * Zone levels after the sessions in `history`: a zone goes up by one level
 * (at most 3, at most 1 under 14) when its hardest exercise was done at least
 * at the range minimum (15 s for holds) in the last 2 sessions in a row, 3 for
 * 14-17 year olds (stima, spec v2 §6.3). Only sessions after the zone's last
 * change count. Entries recorded without any logged set (`assumed`) never count.
 */
export function levelUp(
  person: Person,
  history: readonly HistoryEntry[],
  catalog: Catalog,
): Record<Zone, ZoneLevel> {
  const max: ZoneLevel = person.age !== null && person.age < 14 ? 1 : 3;
  const teen = isTeen(person.age);
  const needed = teen ? SESSIONS_FOR_LEVEL_UP_TEEN : SESSIONS_FOR_LEVEL_UP;
  const next = { ...levelsAt(person, '9999-12-31') };
  const since = changedSince(person);

  for (const zone of Object.keys(next) as Zone[]) {
    const level = next[zone];
    if (level >= max) continue;
    const reached = hardest(zone, level, person, catalog).some((id) => {
      const exercise = catalog.byId.get(id);
      const last = history
        .filter(
          (entry) => entry.exerciseId === id && !entry.assumed && entry.date >= (since[zone] ?? ''),
        )
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
        .slice(-needed);
      const minimum =
        exercise?.type === 'timed'
          ? TIMED_MIN_SECONDS
          : exercise && repRange(exercise, person.goal, teen).min;
      return (
        !!exercise &&
        last.length === needed &&
        last.every((entry) => entry.reps >= (minimum ?? Infinity))
      );
    });
    if (reached) next[zone] = (level + 1) as ZoneLevel;
  }
  return next;
}

export type LevelChange = {
  zone: Zone;
  from: ZoneLevel;
  to: ZoneLevel;
  /** An exercise of the zone that the plan had before and no longer has. */
  oldExerciseId?: string;
  /** An exercise of the zone that the plan has now and did not have before. */
  newExerciseId?: string;
};

/** What a level-up changes, for the end-of-session summary: the zones and their exercises. */
export function levelChanges(
  prev: Record<Zone, ZoneLevel>,
  next: Record<Zone, ZoneLevel>,
  catalog: Catalog,
  input: EngineInput,
): LevelChange[] {
  const exercisesOf = (levels: Record<Zone, ZoneLevel>, zone: Zone): string[] => {
    const plan = buildPlan(
      { ...input, profile: { ...input.profile, levels, levelHistory: [] } },
      catalog,
    );
    const ids = plan.sessions.flatMap((s) => s.items.map((i) => i.exerciseId));
    return [...new Set(ids)].filter((id) => {
      const e = catalog.byId.get(id);
      return e && zoneOf(e) === zone;
    });
  };
  return (Object.keys(next) as Zone[])
    .filter((zone) => next[zone] !== prev[zone])
    .map((zone) => {
      const before = exercisesOf(prev, zone);
      const after = exercisesOf(next, zone);
      const change: LevelChange = { zone, from: prev[zone], to: next[zone] };
      const oldId = before.find((id) => !after.includes(id));
      const newId = after.find((id) => !before.includes(id));
      if (oldId) change.oldExerciseId = oldId;
      if (newId) change.newExerciseId = newId;
      return change;
    });
}

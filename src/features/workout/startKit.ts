import { EQUIPMENT_IDS, type EquipmentId, getStretch } from '@/data';
import {
  buildCoolDown,
  buildWarmUp,
  type Catalog,
  coolDownSeconds,
  implementOf,
  type LoadedSession,
  mergeSessions,
  type OwnedEquipment,
  warmUpSeconds,
} from '@/engine';

/** What a warm-up or cool-down move needs besides the floor: one of these (data field `needs`). */
export type StretchNeed = 'wall' | 'chair' | 'wall|chair';

export type GearLine = {
  id: EquipmentId;
  /** Loads of the session in kg, ascending, for dumbbells and kettlebells (per hand). */
  weights: number[];
};

export type StartKit = {
  /** The equipment of the exercises, in the order of the equipment list. */
  gear: GearLine[];
  /** What the warm-up and the cool-down need. */
  extras: StretchNeed[];
  /** Seconds of warm-up and cool-down together (of both sessions together, when there are two). */
  warmCoolSeconds: number;
};

/**
 * The equipment the person really uses in a session (the alternative they own, for exercises
 * that accept a dumbbell or a kettlebell), the loads, what warm-up and cool-down need and
 * how long they take. With two sessions (a pair) the gear is the union and warm-up and cool-down cover both.
 */
export function startKit(
  sessions: readonly LoadedSession[],
  catalog: Catalog,
  owned: OwnedEquipment,
): StartKit {
  const used = new Set<EquipmentId>();
  const weights = new Map<EquipmentId, Set<number>>();
  const needs: (readonly ('wall' | 'chair')[])[] = [];

  const addWeight = (id: EquipmentId, kg: number | undefined) => {
    if (kg === undefined || kg <= 0) return;
    const set = weights.get(id) ?? new Set<number>();
    set.add(kg);
    weights.set(id, set);
  };

  for (const session of sessions) {
    for (const item of session.items) {
      const exercise = catalog.byId.get(item.exerciseId);
      if (!exercise) continue;
      const alternative =
        exercise.equipment.find((items) => items.every((id) => owned[id])) ?? exercise.equipment[0];
      for (const id of alternative ?? []) used.add(id);
      const { prescription } = item;
      if (
        prescription.type === 'weighted' &&
        (exercise.loadMode === 'pair' || exercise.loadMode === 'single')
      ) {
        const implement = implementOf(exercise, owned);
        if (implement === 'db' || implement === 'kb') addWeight(implement, prescription.weight);
      }
    }

    // The light set is each person's own.
    const { lightSet } = buildWarmUp(session, catalog);
    const light = lightSet && catalog.byId.get(lightSet.exerciseId);
    if (light && lightSet.weight !== undefined) {
      const implement = implementOf(light, owned);
      if (implement === 'db' || implement === 'kb') addWeight(implement, lightSet.weight);
    }
  }

  // Warm-up and cool-down are done once, on the moves and stretches of all the sessions.
  const [first, ...others] = sessions;
  const together = first && mergeSessions(first, ...others);
  const steps = together
    ? [...buildWarmUp(together, catalog).moves, ...buildCoolDown(together, catalog)]
    : [];
  for (const step of steps) {
    const stretchNeeds = getStretch(step.stretchId)?.needs;
    if (stretchNeeds?.length) needs.push(stretchNeeds);
  }
  const warmCool = together
    ? warmUpSeconds(together, catalog) + coolDownSeconds(together, catalog)
    : 0;

  // A move that accepts a wall or a chair is satisfied by whichever is already needed.
  const singles = new Set<string>();
  for (const alternatives of needs) {
    if (alternatives.length === 1 && alternatives[0]) singles.add(alternatives[0]);
  }
  const extras = new Set<StretchNeed>();
  for (const alternatives of needs) {
    if (alternatives.some((need) => singles.has(need))) continue;
    extras.add(alternatives.length === 1 ? (alternatives[0] as StretchNeed) : 'wall|chair');
  }
  for (const single of singles) extras.add(single as StretchNeed);
  // A box is already "box or chair".
  if (used.has('box')) {
    extras.delete('chair');
    extras.delete('wall|chair');
  }

  return {
    gear: EQUIPMENT_IDS.filter((id) => used.has(id)).map((id) => ({
      id,
      weights: [...(weights.get(id) ?? [])].sort((a, b) => a - b),
    })),
    extras: (['wall', 'chair', 'wall|chair'] as const).filter((need) => extras.has(need)),
    warmCoolSeconds: warmCool,
  };
}

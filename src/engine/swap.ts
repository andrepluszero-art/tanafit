import { chainKey, zoneOfPattern } from '@/data';
import type { Exercise } from '@/data/schema';

import { levelsAt } from './fitnessTest';
import { candidates, type Who } from './plan';
import type { Catalog, EngineInput, PlanItem } from './types';

type SwapInput = Pick<EngineInput, 'equipment' | 'excluded'>;

/** Who is swapping: the current level of the zone of the pattern, and whether they are under 14. */
export function swapAudience(
  profile: Parameters<typeof levelsAt>[0],
  pattern: PlanItem['pattern'],
): Who {
  return {
    level: levelsAt(profile, '9999-12-31')[zoneOfPattern(pattern)],
    minor: profile.age != null && profile.age < 14,
  };
}

/** Progression chains of the other exercises of a session (the one being replaced does not count). */
function chainsOfOthers(
  session: { readonly items: readonly Pick<PlanItem, 'exerciseId'>[] },
  replacedId: string | undefined,
  catalog: Catalog,
): Set<string> {
  return new Set(
    session.items
      .filter((other) => other.exerciseId !== replacedId)
      .flatMap((other) => catalog.byId.get(other.exerciseId) ?? [])
      .map((e) => chainKey(e, catalog.byId)),
  );
}

/**
 * Every exercise the user may put into a slot by hand: same movement pattern,
 * doable with the owned equipment and not excluded, and allowed to the person
 * (`who`: level of the zone, under 14). Includes the current one. With the
 * `session`, variants of a progression chain that another exercise of it is in
 * are left out (the chain of the exercise being replaced is free).
 */
export function slotAlternatives(
  item: Pick<PlanItem, 'pattern'> & { exerciseId?: string },
  input: SwapInput,
  catalog: Catalog,
  who: Who = {},
  session?: { readonly items: readonly Pick<PlanItem, 'exerciseId'>[] },
): Exercise[] {
  const chains = session ? chainsOfOthers(session, item.exerciseId, catalog) : new Set<string>();
  return candidates(item.pattern, input.equipment, catalog.list, new Set(), who).filter(
    (e) => !input.excluded[e.id] && !chains.has(chainKey(e, catalog.byId)),
  );
}

/**
 * Candidates for the "another exercise" button: alternatives that are not
 * already in the session (nor a variant of the same progression chain as
 * another exercise of it), narrowed to the ones that train the same primary
 * muscles whenever there are any.
 */
export function swapPool(
  session: { readonly items: readonly Pick<PlanItem, 'exerciseId'>[] },
  item: Pick<PlanItem, 'pattern' | 'exerciseId'>,
  input: SwapInput,
  catalog: Catalog,
  who: Who = {},
): Exercise[] {
  const current = catalog.byId.get(item.exerciseId);
  const inSession = new Set(session.items.map((other) => other.exerciseId));
  const pool = slotAlternatives(item, input, catalog, who, session).filter(
    (e) => !inSession.has(e.id),
  );
  const sameMuscles = pool.filter((e) => e.primary.some((m) => current?.primary.includes(m)));
  return sameMuscles.length > 0 ? sameMuscles : pool;
}

/**
 * Picks a random replacement, avoiding `avoid` (the exercise the user just
 * swapped away from) unless it is the only option. `random` returns a number
 * in [0, 1), like `Math.random`.
 */
export function pickRandomSwap(
  pool: readonly Exercise[],
  random: () => number,
  avoid?: string,
): Exercise | undefined {
  const fresh = pool.filter((e) => e.id !== avoid);
  const options = fresh.length > 0 ? fresh : pool;
  return options[Math.min(options.length - 1, Math.floor(random() * options.length))];
}

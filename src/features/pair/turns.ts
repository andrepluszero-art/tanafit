import { requireExercise } from '@/data';
import { type Goal, type LoadedItem, type LoadedSession, pairBlocks } from '@/engine';
import type { Person, SetLogs } from '@/store';

export { type LastSet, restLeft } from '@/engine';

/** The two people, in the order they take their turns within a set. */
export const PEOPLE: readonly Person[] = ['me', 'p2'];

/** One exercise of the shared session: the item of each person who has it (matched by slot key). */
export type Slot = {
  key: string;
  items: Partial<Record<Person, LoadedItem>>;
  /**
   * Alternating sets: the two slots with the same group are done in turns, A1 me, A1 partner, A2
   * me, A2 partner, back to A1. It is the owner's pairing, applied by slot key to both people.
   */
  group?: string;
  /**
   * People for whom the owner's pairing does not hold (their own exercises or goal do not allow
   * it, or they lack one of the two): they do the sets of these exercises in a row, with the normal rest.
   */
  straight?: Partial<Record<Person, true>>;
};

/** One set of one person: the unit of a turn. */
export type Turn = { slot: number; person: Person; set: number; item: LoadedItem };

/** Where the workout is: the turn being done. */
export type TurnPos = { slot: number; person: Person; set: number };

export type PairLogs = Record<Person, SetLogs>;
export type PairSkipped = Record<Person, readonly string[]>;

/**
 * Pairs the exercises of the two sessions by slot key. The owner's order comes first; a slot only the
 * partner has follows. A slot only one person has is done by that person alone. With `goals` the
 * owner's alternating pairs are checked again for each person on their own exercises and goal: where
 * the rules of the pairing fail for a person (or they lack one of the two exercises) the slots are
 * marked `straight` for them.
 */
export function pairSlots(
  mine: LoadedSession,
  theirs: LoadedSession,
  goals?: Record<Person, Goal>,
): Slot[] {
  const slots: Slot[] = mine.items.map((item) => {
    const other = theirs.items.find((candidate) => candidate.key === item.key);
    return {
      key: item.key,
      items: { me: item, ...(other && { p2: other }) },
      ...(item.group !== undefined && { group: item.group }),
    };
  });
  for (const item of theirs.items) {
    if (!slots.some((slot) => slot.key === item.key))
      slots.push({ key: item.key, items: { p2: item } });
  }
  if (goals) {
    slots.forEach((slot, index) => {
      const mate = mateSlot(slots, index);
      if (mate === undefined || mate < index) return;
      for (const person of PEOPLE) {
        const pair = [slot, slots[mate]!].map((s) => s.items[person]);
        const [a, b] = pair;
        const ok =
          a &&
          b &&
          pairBlocks([requireExercise(a.exerciseId), requireExercise(b.exerciseId)], goals[person])
            .length === 1;
        if (ok) continue;
        for (const s of [slot, slots[mate]!]) s.straight = { ...s.straight, [person]: true };
      }
    });
  }
  return slots;
}

/**
 * The other slot of an alternating pair (same group), or undefined when the slot is done in a row.
 * With `person`: undefined also when the pairing does not hold for that person.
 */
export function mateSlot(
  slots: readonly Slot[],
  index: number,
  person?: Person,
): number | undefined {
  const group = slots[index]?.group;
  if (group === undefined || (person && slots[index]?.straight?.[person])) return undefined;
  const mate = slots.findIndex((slot, i) => i !== index && slot.group === group);
  return mate === -1 ? undefined : mate;
}

/**
 * The sets in the order they are done: exercise by exercise, and inside one the owner's set 1, the
 * partner's set 1, the owner's set 2... When one has fewer sets the other simply goes on. Two
 * slots in alternation go in turns: A1 me, A1 partner, A2 me, A2 partner, then A1 again; the set
 * of the other person is the rest of each.
 */
export function turnsOf(slots: readonly Slot[]): Turn[] {
  const done = new Set<number>();
  return slots.flatMap((_, index) => {
    if (done.has(index)) return [];
    const mate = mateSlot(slots, index);
    const group = mate !== undefined && mate > index ? [index, mate] : [index];
    for (const i of group) done.add(i);
    const turnsOfSet = (set: number, slot: number, person: Person): Turn[] => {
      const item = slots[slot]?.items[person];
      return item && set < item.sets ? [{ slot, person, set, item }] : [];
    };
    const mixed = group.length === 2 && PEOPLE.some((person) => slots[index]?.straight?.[person]);
    if (mixed) {
      // The owner's pair is kept for those it holds for; the others do each exercise in a row.
      // The two lists are merged one turn each, the owner first.
      const lists = PEOPLE.map((person) => {
        const rounds = Math.max(...group.map((i) => slots[i]?.items[person]?.sets ?? 0));
        return slots[index]?.straight?.[person]
          ? group.flatMap((slot) =>
              Array.from({ length: slots[slot]?.items[person]?.sets ?? 0 }, (_, set) =>
                turnsOfSet(set, slot, person),
              ).flat(),
            )
          : Array.from({ length: rounds }, (_, set) =>
              group.flatMap((slot) => turnsOfSet(set, slot, person)),
            ).flat();
      });
      const length = Math.max(...lists.map((list) => list.length));
      return Array.from({ length }, (_, i) => lists.flatMap((list) => list[i] ?? [])).flat();
    }
    const rounds = Math.max(
      ...group.flatMap((i) => PEOPLE.map((person) => slots[i]?.items[person]?.sets ?? 0)),
    );
    return Array.from({ length: rounds }, (_, set) =>
      group.flatMap((slot) => PEOPLE.flatMap((person) => turnsOfSet(set, slot, person))),
    ).flat();
  });
}

const logged = (logs: PairLogs, sessionId: string, turn: Turn) =>
  logs[turn.person][sessionId]?.[turn.item.exerciseId]?.[turn.set] ?? null;

/** True when the turn is already logged or its exercise is skipped by that person. */
export function isDone(
  turn: Turn,
  sessionId: string,
  logs: PairLogs,
  skipped: PairSkipped,
): boolean {
  return (
    skipped[turn.person].includes(turn.item.exerciseId) || logged(logs, sessionId, turn) !== null
  );
}

/** The index of a position in the list of turns; 0 when it is not there any more. */
export function indexOfPos(turns: readonly Turn[], pos: TurnPos): number {
  return Math.max(
    0,
    turns.findIndex((t) => t.slot === pos.slot && t.person === pos.person && t.set === pos.set),
  );
}

/** The first turn not done from `from` on, wrapping around; null when every turn is done. */
export function nextOpenTurn(
  turns: readonly Turn[],
  sessionId: string,
  logs: PairLogs,
  skipped: PairSkipped,
  from = 0,
): Turn | null {
  const start = Math.min(Math.max(0, from), turns.length);
  const order = [...turns.slice(start), ...turns.slice(0, start)];
  return order.find((turn) => !isDone(turn, sessionId, logs, skipped)) ?? null;
}

/** The turn where a person lands on an exercise: its first open one, or the last when all are done. */
export function enterSlot(
  turns: readonly Turn[],
  slot: number,
  sessionId: string,
  logs: PairLogs,
  skipped: PairSkipped,
): Turn | null {
  const inSlot = turns.filter((turn) => turn.slot === slot);
  return inSlot.find((turn) => !isDone(turn, sessionId, logs, skipped)) ?? inSlot.at(-1) ?? null;
}

/** The time now, in milliseconds (kept apart so that the screen only reads the clock in handlers). */
export const clock = () => Date.now();

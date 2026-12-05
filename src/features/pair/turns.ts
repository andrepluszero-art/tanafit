import type { LoadedItem, LoadedSession } from '@/engine';
import type { Person, SetLogs } from '@/store';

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
};

/** One set of one person: the unit of a turn. */
export type Turn = { slot: number; person: Person; set: number; item: LoadedItem };

/** Where the workout is: the turn being done. */
export type TurnPos = { slot: number; person: Person; set: number };

export type PairLogs = Record<Person, SetLogs>;
export type PairSkipped = Record<Person, readonly string[]>;

/**
 * Pairs the exercises of the two sessions by slot key. The owner's order comes first; a slot only the
 * partner has follows. A slot only one person has is done by that person alone.
 */
export function pairSlots(mine: LoadedSession, theirs: LoadedSession): Slot[] {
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
  return slots;
}

/** The other slot of an alternating pair (same group), or undefined when the slot is done in a row. */
export function mateSlot(slots: readonly Slot[], index: number): number | undefined {
  const group = slots[index]?.group;
  if (group === undefined) return undefined;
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
    const rounds = Math.max(
      ...group.flatMap((i) => PEOPLE.map((person) => slots[i]?.items[person]?.sets ?? 0)),
    );
    return Array.from({ length: rounds }, (_, set) =>
      group.flatMap((slot) =>
        PEOPLE.flatMap((person) => {
          const item = slots[slot]?.items[person];
          return item && set < item.sets ? [{ slot, person, set, item }] : [];
        }),
      ),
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

/** When a person's last set ended and how long they should rest after it. */
export type LastSet = { at: number; rest: number };

/**
 * Seconds a person still has to wait before their next set: the rest planned after their last set,
 * minus what already passed (the other's set was their rest). Zero when there is nothing to wait.
 */
export function restLeft(last: LastSet | undefined, now: number): number {
  return last ? Math.max(0, Math.ceil(last.rest - (now - last.at) / 1000)) : 0;
}

/** The time now, in milliseconds (kept apart so that the screen only reads the clock in handlers). */
export const clock = () => Date.now();

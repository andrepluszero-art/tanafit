import { readPref, writePref } from '@/lib/storage';

const PENDING = 'celebrate';
const DONE = 'celebrated';
const INDEX = 'celebrateIdx';
/** How many phrases each language has (keys celebration.solo.0.. and celebration.pair.0..). */
export const PHRASES = 5;
/** Workouts remembered as already celebrated: older ones can never come back. stima */
const KEEP = 50;

export type Celebration = { phrase: number; pair: boolean };

/** At the tap of "Done": the workout to celebrate once the plan is on screen. */
export function requestCelebration(workoutId: string, pair = false): void {
  writePref(PENDING, JSON.stringify({ id: workoutId, pair }));
}

function celebratedIds(): string[] {
  try {
    const list: unknown = JSON.parse(readPref(DONE) ?? '[]');
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * The celebration due now, if any: only after "Done", once per workout. It is marked as celebrated
 * (and the request removed) right here, so a reload or a Back to the plan never repeats it.
 * The phrase rotates through the list instead of being drawn at random.
 */
export function takeCelebration(): Celebration | null {
  const raw = readPref(PENDING);
  if (raw === null) return null;
  writePref(PENDING, null);
  let request: { id?: unknown; pair?: unknown };
  try {
    request = JSON.parse(raw) as typeof request;
  } catch {
    return null;
  }
  if (typeof request.id !== 'string') return null;
  const done = celebratedIds();
  if (done.includes(request.id)) return null;
  writePref(DONE, JSON.stringify([...done, request.id].slice(-KEEP)));
  const index = Number(readPref(INDEX));
  const phrase = Number.isInteger(index) && index >= 0 ? index % PHRASES : 0;
  writePref(INDEX, String((phrase + 1) % PHRASES));
  return { phrase, pair: request.pair === true };
}

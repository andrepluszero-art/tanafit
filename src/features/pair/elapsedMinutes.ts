/**
 * Minutes a workout really lasted, from its start to now: at least 1, at most the planned length.
 * The cap keeps a workout left open (overnight, or while the other person went on alone) from
 * counting hours that were not spent training.
 */
export function elapsedMinutes(startedAt: number, now: number, plannedMinutes: number): number {
  const real = Math.round((now - startedAt) / 60_000);
  return Math.max(1, Math.min(plannedMinutes, real));
}

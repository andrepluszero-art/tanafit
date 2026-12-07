/** Seconds of the "3, 2, 1" that ends every preparation. */
export const COUNT_SECONDS = 3;
/** Shortest wait before the "3, 2, 1" (also with the voice off). stima */
export const MIN_ANNOUNCE_SECONDS = 5;
/**
 * Characters the voice reads in a second, to size the wait without listening to the end of the
 * speech (`onend` of speechSynthesis is not reliable on phones). stima
 */
export const CHARS_PER_SECOND = 14;
/** Longest wait before the "3, 2, 1": the preparation budget (`WARM_COOL.prepSeconds`) minus it. */
export const MAX_ANNOUNCE_SECONDS = 7;
/** The longest announcement that fits in the longest wait. */
export const MAX_ANNOUNCE_CHARS = MAX_ANNOUNCE_SECONDS * CHARS_PER_SECOND;

/** The first sentence of a text. */
export function firstSentence(text: string): string {
  const match = /^.*?[.!?…](?=\s|$)/s.exec(text.trim());
  return (match?.[0] ?? text).trim();
}

/**
 * What the voice says before a step: "Done." (not for the first), "Next exercise: <name>." and the
 * first sentence of the explanation; when that is too long for the wait, the name alone.
 * `named` is the "Next exercise: <name>." part.
 */
export function announcementFor(finished: string, named: string, explanation: string): string {
  const short = firstSentence(explanation);
  const full = [finished, named, short].filter(Boolean).join(' ');
  return full.length <= MAX_ANNOUNCE_CHARS ? full : [finished, named].filter(Boolean).join(' ');
}

/** Seconds of wait before the "3, 2, 1": the minimum, or as long as the announcement takes. */
export function announceSeconds(announcement: string, voiceOn: boolean): number {
  const needed = voiceOn ? Math.ceil(announcement.length / CHARS_PER_SECOND) : 0;
  return Math.min(MAX_ANNOUNCE_SECONDS, Math.max(MIN_ANNOUNCE_SECONDS, needed));
}

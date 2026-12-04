import cues from '@/data/voiceCues.json';

const CUES: Record<string, string | undefined> = cues;

/**
 * The 1-2 sentence spoken explanation of an exercise, if there is one. The texts come from
 * `src/data/voiceCues.json` (Task 2.2: Italian only; validation too).
 */
export function cueFor(exerciseId: string, lang: string): string | undefined {
  return lang.toLowerCase().startsWith('it') ? CUES[exerciseId] : undefined;
}

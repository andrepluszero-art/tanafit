// stima (spec v2 §7.3): lengths in milliseconds of the two signals
const PATTERNS = {
  /** End of a countdown. */
  go: [200],
  /** One step of a press-and-hold counter. */
  step: [10],
  /** End of a rest. */
  rest: [200, 100, 200],
} as const;

/** A short vibration where the browser has one (Android). Silent, and never throws, elsewhere. */
export function vibrate(kind: keyof typeof PATTERNS): void {
  try {
    if (typeof navigator.vibrate === 'function') navigator.vibrate([...PATTERNS[kind]]);
  } catch {
    // no vibration is better than a broken workout
  }
}

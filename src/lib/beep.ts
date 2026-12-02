let context: AudioContext | undefined;

// stima (spec v2 §7.3): pitch and length of the signals
const SOUNDS = {
  tick: { hz: 880, seconds: 0.12 },
  end: { hz: 660, seconds: 0.5 },
} as const;

/** A short beep with Web Audio. Silent, and never throws, when audio is not available. */
export function beep(kind: 'tick' | 'end'): void {
  try {
    const Audio = window.AudioContext;
    if (!Audio) return;
    context ??= new Audio();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    const { hz, seconds } = SOUNDS[kind];
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = hz;
    gain.gain.value = 0.2;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + seconds);
  } catch {
    // no sound is better than a broken test
  }
}

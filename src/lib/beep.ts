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

// stima (spec v2 §9): a short rising three-note chime for the end-of-workout party
const CHIME = [523, 659, 784] as const;
const CHIME_STEP = 0.12;

/** The party chime, made with Web Audio. Silent, and never throws, when audio is not available. */
export function chime(): void {
  try {
    const Audio = window.AudioContext;
    if (!Audio) return;
    context ??= new Audio();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    const start = context.currentTime;
    CHIME.forEach((hz, i) => {
      if (!context) return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = hz;
      gain.gain.value = 0.15;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start + i * CHIME_STEP);
      oscillator.stop(start + i * CHIME_STEP + CHIME_STEP);
    });
  } catch {
    // no sound is better than a broken test
  }
}

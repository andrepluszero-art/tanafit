
import { readPref, writePref } from './storage';

/** The speech synthesis of the browser, when there is one. */
function synth(): SpeechSynthesis | undefined {
  try {
    return typeof SpeechSynthesisUtterance === 'undefined' ? undefined : globalThis.speechSynthesis;
  } catch {
    return undefined;
  }
}

/** True when the browser can speak. */
export function isVoiceAvailable(): boolean {
  return synth() !== undefined;
}

const PREF_KEY = 'voice';

/** The voice the user chose in the settings (its `voiceURI`), or null for the automatic choice. */
export const getVoicePref = (): string | null => readPref(PREF_KEY);

export function setVoicePref(uri: string | null): void {
  writePref(PREF_KEY, uri);
}

const tagOf = (voice: SpeechSynthesisVoice) => voice.lang.toLowerCase().replace('_', '-');

/**
 * Apple's novelty voices (iOS 17+ lists them for Italian too, also with Italian names): never
 * picked automatically.
 */
const NOVELTY =
  /\b(eddy|flo|grandma|grandpa|nonna|nonno|reed|rocko|sandy|shelley|albert|bad news|good news|bahh|bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|whisper|wobble|zarvox)\b/i;
/** Names that mark the better downloadable voices (iOS "Enhanced"/"Premium", "Migliorata"). */
const QUALITY = /enhanced|premium|migliorat|natural|neural|siri/i;

/** How good a voice of the right language sounds, as far as its name and kind tell. stima */
function score(voice: SpeechSynthesisVoice, wanted: string): number {
  if (NOVELTY.test(voice.name)) return -100;
  return (
    (QUALITY.test(voice.name) ? 10 : 0) +
    (voice.localService ? 2 : 0) +
    (tagOf(voice) === wanted ? 1 : 0) +
    (voice.default ? 1 : 0)
  );
}

/** The voices of the language of `lang` (`it-IT`), best first. */
export function voicesFor(voices: readonly SpeechSynthesisVoice[], lang: string) {
  const wanted = lang.toLowerCase();
  const language = wanted.split('-')[0] ?? wanted;
  return voices
    .filter((voice) => tagOf(voice).split('-')[0] === language)
    .map((voice, index) => ({ voice, index, score: score(voice, wanted) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ voice }) => voice);
}

/** The voice for `lang`: the one chosen in the settings if it is installed, else the best one. */
function pickVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | undefined {
  const ranked = voicesFor(voices, lang);
  const chosen = getVoicePref();
  return ranked.find((voice) => voice.voiceURI === chosen) ?? ranked[0];
}

/** The voices installed on the device; they can arrive late, so `onChange` reports them. */
export function getVoices(): SpeechSynthesisVoice[] {
  try {
    return synth()?.getVoices() ?? [];
  } catch {
    return [];
  }
}

export function onVoicesChanged(listener: () => void): () => void {
  const speech = synth();
  if (typeof speech?.addEventListener === 'function')
    speech.addEventListener('voiceschanged', listener);
  return () => speech?.removeEventListener?.('voiceschanged', listener);
}

/** What `speak` was asked to say and has not finished yet. */
type Pending = {
  utterance: SpeechSynthesisUtterance;
  keep: boolean;
  /** When the estimate says it is over, in ms of the clock. */
  endsAt: number;
  timer: ReturnType<typeof setTimeout>;
  onEnd?: () => void;
};

let pending: Pending[] = [];
const idleListeners = new Set<() => void>();
/** Above zero while `speak` replaces what was said: nobody is told "silent" in between. */
let replacing = 0;

function notifyIfSilent(): void {
  if (pending.length === 0 && replacing === 0)
    for (const listener of [...idleListeners]) listener();
}

/**
 * Seconds the voice takes to read `text`, estimated: the fallback when `onend` does not arrive. It
 * is generous (slower than the 14 characters a second the announcements are sized on) so that a
 * slow real voice ends its phrase with `onend`, not with this timer. stima
 */
const FALLBACK_CHARS_PER_SECOND = 10;
const FALLBACK_EXTRA_SECONDS = 2;
const speechSeconds = (text: string) =>
  text.length / FALLBACK_CHARS_PER_SECOND + FALLBACK_EXTRA_SECONDS;

/** Drops what the clock says is over already (an `onend` that never came, a stale test). */
function prune(): void {
  const now = Date.now();
  for (const entry of pending.filter((p) => p.endsAt <= now)) finish(entry);
}

function finish(entry: Pending): void {
  if (!pending.includes(entry)) return;
  clearTimeout(entry.timer);
  pending = pending.filter((p) => p !== entry);
  try {
    entry.onEnd?.();
  } finally {
    notifyIfSilent();
  }
}

/** True while something is being said or is waiting its turn. */
export function isSpeaking(): boolean {
  prune();
  return pending.length > 0;
}

/**
 * Calls `listener` once, as soon as the voice has nothing left to say: straight away when it is
 * silent (always so with the voice off). Returns the way to stop waiting.
 */
export function whenSilent(listener: () => void): () => void {
  if (!isSpeaking()) {
    listener();
    return () => undefined;
  }
  const once = () => {
    idleListeners.delete(once);
    listener();
  };
  idleListeners.add(once);
  return () => void idleListeners.delete(once);
}

/**
 * Stops whatever is being said (what was waiting is dropped, and its `onEnd` called). With `keep`,
 * a phrase said with `keep` is left alone, and so is everything before it. Silent, and never
 * throws, when speech is not available.
 */
export function cancel({ keep = false }: { keep?: boolean } = {}): void {
  if (keep && pending.some((p) => p.keep)) return;
  try {
    synth()?.cancel();
  } catch {
    // no voice is better than a broken workout
  }
  for (const entry of [...pending]) finish(entry);
}

type SpeakOptions = {
  lang: string;
  /** Wait for what is being said to end instead of cutting it off. */
  queue?: boolean;
  /** Survive `cancel({ keep: true })` (the unmount of the screen that said it). */
  keep?: boolean;
  /** Called when the phrase ends, is cut off, or cannot be said at all. */
  onEnd?: () => void;
};

/**
 * Says `text`: after cutting off the previous announcement so they never pile up, or after it
 * ends with `queue`. Silent, and never throws, when speech is not available (`onEnd` is called
 * at once then).
 */
export function speak(
  text: string,
  { lang, queue = false, keep = false, onEnd }: SpeakOptions,
): void {
  const speech = synth();
  if (!speech || !text) {
    onEnd?.();
    return;
  }
  let entry: Pending | undefined;
  try {
    if (!queue) {
      replacing++;
      try {
        cancel();
      } finally {
        replacing--;
      }
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    const voice = pickVoice(speech.getVoices(), lang);
    if (voice) utterance.voice = voice;
    prune();
    const now = Date.now();
    const start = queue ? Math.max(now, ...pending.map((p) => p.endsAt)) : now;
    const endsAt = start + speechSeconds(text) * 1000;
    const own: Pending = {
      utterance,
      keep,
      endsAt,
      timer: setTimeout(() => finish(own), endsAt - now),
      onEnd,
    };
    entry = own;
    pending.push(own);
    utterance.onend = () => finish(own);
    utterance.onerror = () => finish(own);
    speech.speak(utterance);
  } catch {
    // no voice is better than a broken workout
    if (entry) finish(entry);
    else {
      onEnd?.();
      notifyIfSilent();
    }
  }
}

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
  if (!speech || typeof speech.addEventListener !== 'function') return () => {};
  speech.addEventListener('voiceschanged', listener);
  return () => speech.removeEventListener('voiceschanged', listener);
}

/** Stops whatever is being said. Silent, and never throws, when speech is not available. */
export function cancel(): void {
  try {
    synth()?.cancel();
  } catch {
    // no voice is better than a broken workout
  }
}

/**
 * Says `text`, after cutting off the previous announcement so they never pile up.
 * Silent, and never throws, when speech is not available.
 */
export function speak(text: string, { lang }: { lang: string }): void {
  const speech = synth();
  if (!speech || !text) return;
  try {
    speech.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    const voice = pickVoice(speech.getVoices(), lang);
    if (voice) utterance.voice = voice;
    speech.speak(utterance);
  } catch {
    // no voice is better than a broken workout
  }
}

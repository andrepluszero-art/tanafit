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

/** A voice for `lang` (`it-IT`): the exact tag first, then any voice of the same language. */
function pickVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | undefined {
  const wanted = lang.toLowerCase();
  const language = wanted.split('-')[0] ?? wanted;
  return (
    voices.find((voice) => voice.lang.toLowerCase().replace('_', '-') === wanted) ??
    voices.find((voice) => voice.lang.toLowerCase().replace('_', '-').split('-')[0] === language)
  );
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

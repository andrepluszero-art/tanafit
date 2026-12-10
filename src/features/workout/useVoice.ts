import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { toLocale } from '@/i18n/locale';
import { cancel, isVoiceAvailable, speak } from '@/lib/voice';
import { actions, useAppStore } from '@/store';

/** The voice language of each app language. */
export const VOICE_TAGS = { it: 'it-IT', en: 'en-US' } as const;

/**
 * The voice guide of the workout: whether it is on, a `say` that does nothing when it is off
 * (stable, so effects can use it without re-running) and the switch. On by default when the browser
 * can speak. stima (spec v2 §7.3)
 */
export function useVoice() {
  const { i18n } = useTranslation();
  const available = isVoiceAvailable();
  const preference = useAppStore((store) => store.state.voice);
  const enabled = available && (preference ?? true);
  const locale = toLocale(i18n.language);

  const live = useRef({ enabled, locale });
  // Before the passive effects of the children, which may speak as they appear.
  useLayoutEffect(() => {
    live.current = { enabled, locale };
  });

  const say = useCallback<Say>((text, options) => {
    if (live.current.enabled) speak(text, { ...options, lang: VOICE_TAGS[live.current.locale] });
    else options?.onEnd?.();
  }, []);
  const stop = useCallback(() => cancel(), []);

  useEffect(() => {
    if (!enabled) cancel();
  }, [enabled]);
  // Leaving the workout silences it, except a phrase said with `keep` (and what comes before it).
  useEffect(() => () => cancel({ keep: true }), []);

  const toggle = () => actions.setVoice(!enabled);
  return { available, enabled, locale, say, stop, toggle };
}

/** What `say` can be asked besides the text. */
export type SayOptions = {
  /** Wait for what is being said instead of cutting it off. */
  queue?: boolean;
  /** Not cancelled when the screen that said it goes away. */
  keep?: boolean;
  /** Called when the phrase ends or is cut off; at once when the voice is off. */
  onEnd?: () => void;
};
export type Say = (text: string, options?: SayOptions) => void;

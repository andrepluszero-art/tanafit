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

  const say = useCallback((text: string) => {
    if (live.current.enabled) speak(text, { lang: VOICE_TAGS[live.current.locale] });
  }, []);

  useEffect(() => {
    if (!enabled) cancel();
  }, [enabled]);
  // Leaving the workout silences it.
  useEffect(() => cancel, []);

  const toggle = () => actions.setVoice(!enabled);
  return { available, enabled, locale, say, toggle };
}

export type Say = (text: string) => void;

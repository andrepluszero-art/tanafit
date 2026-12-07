import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { VOICE_TAGS } from '@/features/workout/useVoice';
import { toLocale } from '@/i18n/locale';
import { chime } from '@/lib/beep';
import { isVoiceAvailable, speak } from '@/lib/voice';
import { useAppStore } from '@/store';

import styles from './Celebration.module.css';
import { type Celebration as Due, takeCelebration } from './celebrationStore';

/** How long the confetti falls and how long the message stays before it closes by itself. stima */
const CONFETTI_MS = 2000;
const CLOSE_MS = 3000;
/** The live region is mounted empty and filled after this, so screen readers announce the text. */
const ANNOUNCE_DELAY_MS = 100;
/** Pieces of confetti, made by hand with CSS. stima */
const PIECES = 36;
const COLORS = ['--accent', '--good', '--person-me', '--person-partner', '--heat-2'] as const;

/** After "Done": confetti, a short sound and one sentence (also spoken), once per workout. */
export function Celebration() {
  const [due, setDue] = useState<Due | null>(null);
  // Taken in an effect: it marks the workout as celebrated, and the state set by the first of
  // StrictMode's two runs is the one that stays.
  useEffect(() => {
    const next = takeCelebration();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads localStorage, once, on arrival
    if (next) setDue(next);
  }, []);
  const close = useCallback(() => setDue(null), []);
  return due ? <Party due={due} onClose={close} /> : null;
}

function Party({ due, onClose }: { due: Due; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  // Not `useVoice`: it silences the speech when it unmounts, which would cut the sentence short
  // when the card closes. The voice preference is still respected.
  const preference = useAppStore((store) => store.state.voice);
  const enabled = isVoiceAvailable() && (preference ?? true);
  const [announced, setAnnounced] = useState(false);
  const [calm] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  );
  const [confetti, setConfetti] = useState(!calm);
  const phrase = t(`celebration.${due.pair ? 'pair' : 'solo'}.${due.phrase}`);

  useEffect(() => {
    if (enabled) {
      chime();
      speak(phrase, { lang: VOICE_TAGS[toLocale(i18n.language)] });
    }
    // Once, when the party starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const show = window.setTimeout(() => setAnnounced(true), ANNOUNCE_DELAY_MS);
    return () => window.clearTimeout(show);
  }, []);
  useEffect(() => {
    const stop = window.setTimeout(() => setConfetti(false), CONFETTI_MS);
    const close = window.setTimeout(onClose, CLOSE_MS);
    return () => {
      window.clearTimeout(stop);
      window.clearTimeout(close);
    };
  }, [onClose]);

  return (
    <div className={styles.layer}>
      {confetti && (
        <div className={styles.confetti} aria-hidden="true">
          {Array.from({ length: PIECES }, (_, i) => (
            <span
              key={i}
              className={styles.piece}
              style={{
                left: `${(i * 37) % 100}%`,
                background: `var(${COLORS[i % COLORS.length]})`,
                animationDelay: `${((i * 7) % 10) * 60}ms`,
                animationDuration: `${1400 + ((i * 13) % 6) * 100}ms`,
                ['--drift' as string]: `${((i * 11) % 9) - 4}rem`,
              }}
            />
          ))}
        </div>
      )}
      <button type="button" className={styles.card} onClick={onClose}>
        <span role="status">{announced ? phrase : ''}</span>
      </button>
    </div>
  );
}

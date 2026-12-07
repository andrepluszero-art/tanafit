import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useVoice } from '@/features/workout/useVoice';
import { chime } from '@/lib/beep';

import styles from './Celebration.module.css';
import { type Celebration as Due, takeCelebration } from './celebrationStore';

/** How long the confetti falls and how long the message stays before it closes by itself. stima */
const CONFETTI_MS = 2000;
const CLOSE_MS = 3000;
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
  return due ? <Party due={due} onClose={() => setDue(null)} /> : null;
}

function Party({ due, onClose }: { due: Due; onClose: () => void }) {
  const { t } = useTranslation();
  const { enabled, say } = useVoice();
  const [calm] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  );
  const [confetti, setConfetti] = useState(!calm);
  const phrase = t(`celebration.${due.pair ? 'pair' : 'solo'}.${due.phrase}`);

  useEffect(() => {
    if (enabled) {
      chime();
      say(phrase);
    }
    // Once, when the party starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        <span role="status">{phrase}</span>
      </button>
    </div>
  );
}

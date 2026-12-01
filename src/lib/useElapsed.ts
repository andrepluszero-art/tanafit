import { useEffect, useState } from 'react';

/** Whole seconds since `startedAt`, refreshed every second. Derived from the clock, never counted. */
export function useElapsed(startedAt: number): number {
  const [seconds, setSeconds] = useState(() => Math.floor((Date.now() - startedAt) / 1000));

  useEffect(() => {
    const read = () => setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    const interval = setInterval(read, 1000);
    // The tab may have been hidden: timers are suspended, so catch up at once.
    document.addEventListener('visibilitychange', read);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', read);
    };
  }, [startedAt]);

  return Math.max(0, seconds);
}

/** `m:ss`, or `h:mm:ss` from one hour on. */
export function clock(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

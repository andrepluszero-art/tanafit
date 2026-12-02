import { useCallback, useEffect, useState } from 'react';

/**
 * A countdown from `seconds`. It is computed from the clock at the moment of
 * `start`, never by counting ticks: a throttled or suspended tab catches up
 * as soon as it wakes. Ticks only refresh the clock reading.
 */
export function useCountdown(seconds: number): {
  remaining: number;
  running: boolean;
  start: () => void;
  stop: () => void;
} {
  const [clock, setClock] = useState<{ endsAt: number; now: number } | null>(null);
  const active = clock !== null;

  const remaining = clock
    ? Math.max(0, Math.min(seconds, Math.ceil((clock.endsAt - clock.now) / 1000)))
    : seconds;
  const running = active && remaining > 0;

  useEffect(() => {
    if (!running) return;
    const refresh = () => setClock((c) => (c ? { ...c, now: Date.now() } : c));
    const interval = setInterval(refresh, 250);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [running]);

  const start = useCallback(() => {
    const now = Date.now();
    setClock({ endsAt: now + seconds * 1000, now });
  }, [seconds]);
  const stop = useCallback(() => setClock(null), []);

  return { remaining, running, start, stop };
}

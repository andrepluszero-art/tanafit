import {
  type PointerEvent,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';

import { vibrate } from './vibrate';

/** Press-and-hold: first pause, then slow repeats, then fast ones. Milliseconds, stima. */
export const HOLD_FIRST_MS = 400;
export const HOLD_SLOW_MS = 150;
export const HOLD_FAST_MS = 80;
/** Slow repeats before the fast ones start. */
export const HOLD_SLOW_STEPS = 8;

/**
 * Handlers for a button that repeats while it is held down. `step` does one step and returns false
 * when it cannot go on (the limit): the repeat stops. A tap is one step, a key press (Enter or
 * Space) is one step, a long press repeats, first slowly and then faster. Every step vibrates
 * lightly, where the phone can. The repeat stops on release, cancel, leaving the button, losing the
 * focus of the window and hiding the page. The long-press menu is blocked.
 */
export function usePressRepeat(step: () => boolean) {
  const stepRef = useRef(step);
  useLayoutEffect(() => {
    stepRef.current = step;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pressed = useRef(false);

  const stop = useCallback(() => {
    pressed.current = false;
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  const once = useCallback(() => {
    const moved = stepRef.current();
    if (moved) vibrate('step');
    return moved;
  }, []);

  const start = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      // Only the main button of a mouse; touch and pen always have button 0.
      if (event.button) return;
      stop();
      pressed.current = true;
      if (!once()) return;
      let repeats = 0;
      const next = () => {
        if (!pressed.current) return;
        if (!once()) return stop();
        repeats += 1;
        timer.current = setTimeout(next, repeats < HOLD_SLOW_STEPS ? HOLD_SLOW_MS : HOLD_FAST_MS);
      };
      timer.current = setTimeout(next, HOLD_FIRST_MS);
    },
    [once, stop],
  );

  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop();
    };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      stop();
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [stop]);

  return {
    onPointerDown: start,
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    // A tap is already counted on pointer down: only a click from the keyboard (detail 0) steps here.
    onClick: (event: SyntheticEvent<HTMLElement> & { detail: number }) => {
      if (event.detail === 0) once();
    },
    onContextMenu: (event: SyntheticEvent) => event.preventDefault(),
  };
}

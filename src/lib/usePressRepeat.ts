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

/** A finger that moves more than this many pixels is scrolling, not pressing. */
export const MOVE_LIMIT_PX = 10;

/**
 * Handlers for a button that repeats while it is held down. `step` does one step and returns false
 * when it cannot go on (the limit): the repeat stops. A tap counts one step when the finger is
 * lifted (never when it started a scroll), a key press (Enter or Space) is one step, a long press
 * (400 ms) repeats, first slowly and then faster. Every step vibrates lightly, where the phone can.
 * The press is cancelled, with no step, when the finger moves past a few pixels, on cancel, leaving
 * the button, losing the focus of the window and hiding the page. The long-press menu is blocked.
 */
export function usePressRepeat(step: () => boolean) {
  const stepRef = useRef(step);
  useLayoutEffect(() => {
    stepRef.current = step;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pressed = useRef(false);
  const repeating = useRef(false);
  const origin = useRef({ x: 0, y: 0 });

  const stop = useCallback(() => {
    pressed.current = false;
    repeating.current = false;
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
      origin.current = { x: event.clientX, y: event.clientY };
      let repeats = 0;
      const next = () => {
        if (!pressed.current) return;
        repeating.current = true;
        if (!once()) return stop();
        repeats += 1;
        timer.current = setTimeout(next, repeats < HOLD_SLOW_STEPS ? HOLD_SLOW_MS : HOLD_FAST_MS);
      };
      timer.current = setTimeout(next, HOLD_FIRST_MS);
    },
    [once, stop],
  );

  const release = useCallback(() => {
    // A short press that did not move is a tap: one step. After a hold the repeats were the steps.
    const tap = pressed.current && !repeating.current;
    stop();
    if (tap) once();
  }, [once, stop]);

  const move = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!pressed.current) return;
      const { x, y } = origin.current;
      if (Math.hypot(event.clientX - x, event.clientY - y) > MOVE_LIMIT_PX) stop();
    },
    [stop],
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
    onPointerMove: move,
    onPointerUp: release,
    onPointerCancel: stop,
    onPointerLeave: stop,
    // A tap is counted when the finger is lifted: only a click from the keyboard (detail 0) steps here.
    onClick: (event: SyntheticEvent<HTMLElement> & { detail: number }) => {
      if (event.detail === 0) once();
    },
    onContextMenu: (event: SyntheticEvent) => event.preventDefault(),
  };
}

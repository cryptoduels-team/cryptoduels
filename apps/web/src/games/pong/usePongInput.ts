'use client';

import { useRef } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { FIELD_HEIGHT } from '@cryptoduels/shared/src/games/pong/physics';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

export interface UsePongInputProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  mouseYRef: MutableRefObject<number>;
  keysDownRef: MutableRefObject<Set<string>>;
  /**
   * Optional production-mode callback. When provided, mouse and touch events
   * additionally dispatch the current paddle target at a 30 Hz throttle rate
   * (≤1 dispatch per 33 ms, trailing-edge coalescing ensures the last input
   * value is always sent). Mock mode: omit this prop entirely.
   */
  onPaddleTarget?: (targetY: number) => void;
}

const GAME_KEYS = ['arrowup', 'arrowdown', 'w', 's'];

/**
 * Wires mouse, touch, and keyboard listeners that drive the player's paddle.
 * Mutations land on the refs (no React state) so the rAF game loop can read
 * fresh input without re-renders.
 *
 * In production mode (`onPaddleTarget` provided), each pointer event also
 * triggers a 30 Hz throttled dispatch so the server receives the latest
 * paddle target without flooding the WS connection.
 *
 * Extracted from PongGame to reduce host component size and to make input
 * wiring testable in isolation.
 */
export function usePongInput({ canvasRef, mouseYRef, keysDownRef, onPaddleTarget }: UsePongInputProps) {
  // Ref-mirror keeps onPaddleTarget stable under re-renders without
  // re-subscribing the mount-only effect. Mirrors the pattern used in
  // usePongProductionState for onGameOver.
  const onPaddleTargetRef = useRef(onPaddleTarget);
  // react-doctor-disable-next-line react-hooks-js/refs -- latest-prop ref mirror; read only in the post-commit input dispatch closure, not render
  onPaddleTargetRef.current = onPaddleTarget;

  const lastDispatchMsRef = useRef<number>(0);
  const pendingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useMountEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    /** 30 Hz throttle + 33 ms trailing coalescing. Keyboard excluded — see JSDoc above. */
    function maybeDispatch() {
      const cb = onPaddleTargetRef.current;
      if (!cb) return;
      const now = performance.now();
      const elapsed = now - lastDispatchMsRef.current;
      if (elapsed >= 33) {
        cb(mouseYRef.current);
        lastDispatchMsRef.current = now;
        if (pendingTimeoutRef.current !== null) {
          clearTimeout(pendingTimeoutRef.current);
          pendingTimeoutRef.current = null;
        }
        return;
      }
      // Already pending → coalesces automatically (reads mouseYRef on fire).
      if (pendingTimeoutRef.current !== null) return;
      pendingTimeoutRef.current = setTimeout(() => {
        onPaddleTargetRef.current?.(mouseYRef.current);
        lastDispatchMsRef.current = performance.now();
        pendingTimeoutRef.current = null;
      }, 33 - elapsed);
    }

    // Mouse — arrow consts preserve `canvas` narrowing from the outer guard
    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseYRef.current = ((e.clientY - rect.top) / rect.height) * FIELD_HEIGHT;
      maybeDispatch();
    };

    // Touch (mobile) — calls preventDefault, so passive: false is required
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      const touch = e.touches[0];
      if (!touch) return;
      const rect = canvas.getBoundingClientRect();
      mouseYRef.current = ((touch.clientY - rect.top) / rect.height) * FIELD_HEIGHT;
      maybeDispatch();
    };

    // Keyboard (accessibility: W/S or ArrowUp/ArrowDown). Continuous key-state
    // tracking — actual paddle movement happens in the rAF game loop.
    function onKeyDown(e: KeyboardEvent) {
      const key = e.key.toLowerCase();
      if (GAME_KEYS.includes(key)) {
        e.preventDefault();
        keysDownRef.current.add(key);
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      keysDownRef.current.delete(e.key.toLowerCase());
    }
    function onBlur() {
      keysDownRef.current.clear();
    }

    canvas.addEventListener('mousemove', onMove);
    // passive: false REQUIRED — onTouchMove calls preventDefault() to suppress
    // page scroll. A passive listener would silently ignore preventDefault.
    // react-doctor's `client-passive-event-listeners` rule only inspects the
    // listener name, not the options object, so it flags the explicit
    // `{ passive: false }` opt-out as if it were missing. FP suppression.
    // react-doctor-disable-next-line react-doctor/client-passive-event-listeners
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    // react-doctor-disable-next-line react-doctor/client-passive-event-listeners
    canvas.addEventListener('touchstart', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchstart', onTouchMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      // Clear any pending trailing dispatch so unmount never fires a late callback.
      if (pendingTimeoutRef.current !== null) {
        clearTimeout(pendingTimeoutRef.current);
        pendingTimeoutRef.current = null;
      }
    };
  });
}

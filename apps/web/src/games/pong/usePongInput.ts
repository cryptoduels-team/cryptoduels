'use client';

import type { MutableRefObject, RefObject } from 'react';
import { FIELD_HEIGHT } from '@/games/pong/PongPhysics';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

interface UsePongInputProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  mouseYRef: MutableRefObject<number>;
  keysDownRef: MutableRefObject<Set<string>>;
}

const GAME_KEYS = ['arrowup', 'arrowdown', 'w', 's'];

/**
 * Wires mouse, touch, and keyboard listeners that drive the player's paddle.
 * Mutations land on the refs (no React state) so the rAF game loop can read
 * fresh input without re-renders.
 *
 * Extracted from PongGame to reduce host component size and to make input
 * wiring testable in isolation.
 */
export function usePongInput({ canvasRef, mouseYRef, keysDownRef }: UsePongInputProps) {
  useMountEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Mouse — arrow consts preserve `canvas` narrowing from the outer guard
    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseYRef.current = ((e.clientY - rect.top) / rect.height) * FIELD_HEIGHT;
    };

    // Touch (mobile) — calls preventDefault, so passive: false is required
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      const touch = e.touches[0];
      if (!touch) return;
      const rect = canvas.getBoundingClientRect();
      mouseYRef.current = ((touch.clientY - rect.top) / rect.height) * FIELD_HEIGHT;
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
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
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
    };
  });
}

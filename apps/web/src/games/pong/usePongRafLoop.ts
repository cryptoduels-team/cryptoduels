'use client';

import type { PongState } from '@cryptoduels/shared/src/games/pong/physics';
import { type RefObject, useEffect } from 'react';
import { drawFrame } from '@/games/pong/drawFrame';
import { getCanvasTokens } from '@/games/shared/canvas-tokens';

const CANVAS_W = 800;
const CANVAS_H = 500;

interface UsePongRafLoopArgs {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  stateRef: RefObject<PongState>;
  /** Skip rendering until the first `pong:game_start` flips this true. */
  enabled: boolean;
}

/**
 * rAF draw loop for Pong production mode. Renders `stateRef.current` via
 * `drawFrame`. DPR scaling resets the canvas transform on every change so
 * `scale()` is never accumulated (matters when the window moves between
 * monitors with different pixel densities).
 */
export function usePongRafLoop({ canvasRef, stateRef, enabled }: UsePongRafLoopArgs): void {
  useEffect(() => {
    // Local-per-run flags: a remount/enable-flip never sees stale state from
    // the previous run, and the queued `loop()` from the previous run respects
    // its own `cancelled` capture even if a new effect run is already starting.
    //
    // canvasRef + stateRef are stable refs across renders, so listing them in
    // the deps array does NOT cause re-runs — the array exists to satisfy
    // exhaustive-deps lint (React 19 + react.review) without suppressions.
    let cancelled = false;
    let rafId = 0;
    const tokens = getCanvasTokens();

    function loop() {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (canvas && enabled) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          if (canvas.width !== CANVAS_W * dpr) {
            canvas.width = CANVAS_W * dpr;
            canvas.height = CANVAS_H * dpr;
            // setTransform clears any prior scale; without it, repeated DPR
            // changes (monitor swap) compound onto the same context.
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.scale(dpr, dpr);
          }
          drawFrame(ctx, CANVAS_W, CANVAS_H, stateRef.current, tokens);
        }
      }
      rafId = requestAnimationFrame(loop);
    }

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [enabled, canvasRef, stateRef]);
}

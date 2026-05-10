'use client';

import { m } from 'framer-motion';
import type { Ref } from 'react';

interface PongCanvasProps {
  canvasRef: Ref<HTMLCanvasElement>;
}

/**
 * Animated Pong canvas. Visual-only — all game logic and rAF loop live in
 * PongGame. Extracted to keep the host component below the react-doctor
 * `no-giant-component` threshold.
 */
export function PongCanvas({ canvasRef }: PongCanvasProps) {
  return (
    <m.canvas
      ref={canvasRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="w-full max-w-[800px] cursor-none touch-none rounded-lg"
      style={{ aspectRatio: '8 / 5', border: '1px solid var(--border-subtle)' }}
      aria-label="Campo de Pong"
    />
  );
}

'use client';

import { m } from 'motion/react';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

/**
 * Decorative overlays behind the Higher/Lower numbers.
 *
 * `ring` pulses while the seed resolves; `glow` marks the winner in the feedback
 * phase. They were two inline `m.div` blocks with the same shape, the same
 * entrance and the same size plumbing, so the difference between them is data
 * here, not copy-paste.
 */
const PRESETS = {
  ring: {
    className: 'absolute rounded-full',
    style: { border: '2px solid var(--accent-border-translucent)' },
    initial: { opacity: 0, scale: 0.8 },
    animate: { opacity: [0.5, 0.15] as number[], scale: [1, 1.2] as number[] },
    exit: { opacity: 0 },
    transition: {
      duration: motionDurationS.loop,
      repeat: Number.POSITIVE_INFINITY,
      ease: 'linear' as const,
    },
  },
  glow: {
    className: 'absolute rounded-full pointer-events-none',
    style: {
      background: 'radial-gradient(ellipse, var(--accent-border-translucent) 0%, transparent 70%)',
    },
    initial: { opacity: 0, scale: 0.8 },
    animate: { opacity: 1, scale: 1.2 },
    exit: { opacity: 0 },
    transition: { duration: motionDurationS.interaction, ease: motionEase.interaction },
  },
} as const;

export function Halo({
  mode,
  width,
  height,
}: {
  mode: keyof typeof PRESETS;
  width: number;
  height: number;
}) {
  const preset = PRESETS[mode];

  return (
    <m.div
      className={preset.className}
      style={{ ...preset.style, width, height }}
      initial={preset.initial}
      animate={preset.animate}
      exit={preset.exit}
      transition={preset.transition}
    />
  );
}

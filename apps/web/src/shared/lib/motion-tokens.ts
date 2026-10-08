/**
 * Motion tokens — TypeScript source of truth for animation timing.
 *
 * Values MUST stay in sync with the CSS custom properties in
 * `apps/web/app/tokens/base.css` (search "Motion duration tokens"). Use these
 * tokens for Motion (`motion/react`) transitions; use the CSS variables for
 * pure-CSS transitions where springs are not available.
 *
 * `motion-tokens.test.ts` asserts the CSS↔TS parity so the two cannot drift.
 *
 * Status: NOT yet imported by any component — adopt it where Motion
 * (`motion/react`) transitions are authored, instead of inline duration/easing
 * numbers, and delete the numbers it replaces.
 */

/** Cubic-bezier control points `(x1, y1, x2, y2)`. */
export type Bezier = readonly [number, number, number, number];

export const motionEase = {
  /** Standard decelerate — entrances. */
  out: [0.16, 1, 0.3, 1] as Bezier,
  /** Symmetric in-out — loops and reversible states. */
  inOut: [0.65, 0, 0.35, 1] as Bezier,
  /** Apple-style default. */
  apple: [0.25, 0.1, 0.25, 1] as Bezier,
  /** Premium settle — large reveals. */
  premium: [0.32, 0.72, 0, 1] as Bezier,
} as const;

export const motionDurationMs = {
  fast: 150,
  base: 250,
  slow: 400,
  dramatic: 600,
} as const;

/** Motion (`motion/react`) takes durations in seconds. */
export const motionDurationS = {
  fast: motionDurationMs.fast / 1000,
  base: motionDurationMs.base / 1000,
  slow: motionDurationMs.slow / 1000,
  dramatic: motionDurationMs.dramatic / 1000,
} as const;

export const motionTokens = {
  durationMs: motionDurationMs,
  durationS: motionDurationS,
  ease: motionEase,
  /** Asymmetric hover timing: fast push, slow settle. */
  hover: { enterMs: 150, exitMs: 200 },
} as const;

export type MotionTokens = typeof motionTokens;

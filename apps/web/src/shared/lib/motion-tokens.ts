/**
 * Motion tokens — TypeScript source of truth for animation timing.
 *
 * Values MUST stay in sync with the CSS custom properties in
 * `apps/web/app/tokens/base.css` (search "Motion duration tokens"). Use these
 * tokens for Motion (`motion/react`) transitions; use the CSS variables for
 * pure-CSS transitions where springs are not available.
 *
 * `motion-tokens.test.ts` asserts the CSS↔TS parity so the two cannot drift.
 */

/** Cubic-bezier control points `(x1, y1, x2, y2)`. */
export type Bezier = readonly [number, number, number, number];

/** HANDOFF-v2 §3.5 duration contract (ms). */
export const motionDurationMs = {
  interaction: 120,
  enter: 180,
  overlay: 240,
  reveal: 420,
  loop: 900,
} as const;

/** Motion (`motion/react`) takes durations in seconds. */
export const motionDurationS = {
  interaction: motionDurationMs.interaction / 1000,
  enter: motionDurationMs.enter / 1000,
  overlay: motionDurationMs.overlay / 1000,
  reveal: motionDurationMs.reveal / 1000,
  loop: motionDurationMs.loop / 1000,
} as const;

/** Cubic-bezier control points — exactly the three curves the contract names. */
export const motionEase = {
  /** ease-out — interactions (hover, press). */
  out: [0.2, 0.7, 0.3, 1] as Bezier,
  /** Symmetric in-out — loops and reversible states. */
  inOut: [0.65, 0, 0.35, 1] as Bezier,
  /** Result reveal curve. */
  reveal: [0.2, 0.8, 0.2, 1] as Bezier,
} as const;

/** Aggregate token object consumed by consumers and the parity test. */
export const motionTokens = {
  durationMs: motionDurationMs,
  durationS: motionDurationS,
  ease: motionEase,
  /** 300 ms ceiling for "most" UI animations (420 ms reveal is the only exception). */
  maxUiMs: 300,
} as const;

export type MotionTokens = typeof motionTokens;

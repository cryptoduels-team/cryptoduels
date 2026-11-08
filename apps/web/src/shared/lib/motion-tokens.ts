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

/**
 * Offsets between two elements of the same reveal. A beat is choreography, not a
 * duration, so it has its own name: it is how long one line waits for another, and
 * it never stands alone.
 */
export const motionDelayS = {
  /** One line lands, then the next. */
  stagger: motionDurationMs.interaction / 1000,
  /** A longer pause between two groups, for results that read top to bottom. */
  pause: (motionDurationMs.interaction * 2) / 1000,
} as const;

/**
 * Every easing the contract allows, named once.
 *
 * HANDOFF-v2 §3.5 asks for the built-in `ease-out` on interaction and custom
 * beziers everywhere else, so `interaction` is the keyword and the rest are
 * control points. Writing `ease: motionEase.interaction` at a call site would be a second
 * vocabulary for the same decision, which is how the two competing scales this
 * PR removed came to exist.
 */
export const motionEase = {
  /** Built-in keyword for hover and press feedback. */
  interaction: 'easeOut',
  /** Decelerate — entrances, exits, overlays. */
  out: [0.2, 0.7, 0.3, 1] as const satisfies Bezier,
  /** Symmetric in-out — elements already on screen that move or morph. */
  inOut: [0.65, 0, 0.35, 1] as const satisfies Bezier,
  /** Result reveal. */
  reveal: [0.2, 0.8, 0.2, 1] as const satisfies Bezier,
} as const;

/**
 * The CSS custom properties this contract owns. The tests that scan the tree — CSS
 * integrity and motion discipline — read this list instead of repeating it, so a
 * new variable cannot be added to one guard and forgotten in the other.
 *
 * In JSX, a Tailwind class reaches these by arbitrary value:
 * `duration-[var(--motion-interaction)]`. In plain CSS, use the variable directly.
 * Both forms are checked by the guards; a numeric class or declaration is not.
 */
export const motionCssVars = [
  '--motion-interaction',
  '--motion-enter',
  '--motion-overlay',
  '--motion-reveal',
  '--motion-loop',
  '--motion-ease-out',
  '--motion-ease-in-out',
  '--motion-ease-reveal',
] as const;

/** Aggregate token object consumed by consumers and the parity test. */
export const motionTokens = {
  durationMs: motionDurationMs,
  durationS: motionDurationS,
  ease: motionEase,
  /** 300 ms ceiling for "most" UI animations (420 ms reveal is the only exception). */
  maxUiMs: 300,
} as const;

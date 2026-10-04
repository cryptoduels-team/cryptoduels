/** Semantic motion tokens — named by INTENT, not by shape.
 *
 * Source of truth for CSS-oriented easing curves and durations.
 * Complements `motion.ts` (Framer Motion spring presets) and
 * `motion-variants.ts` (variant factory).
 *
 * Usage in CSS: `transition: transform var(--duration-normal) cubic-bezier(...)`
 * Usage in TS: `transition={{ duration: motionTokens.duration.fast / 1000, ease: motionTokens.easing.respond }}`
 *
 * Based on design-taste-frontend §3b — semantic motion token system.
 */

export const motionTokens = Object.freeze({
  easing: {
    /** UI elements arriving fast, landing soft (ease-out). Hover states, dropdowns. */
    respond: [0.0, 0.0, 0.2, 1.0] as const,
    /** Elements leaving — accelerate out (ease-in). Toasts exiting, modals closing. */
    exit: [0.4, 0.0, 1.0, 1.0] as const,
    /** Overshoot spring — toasts, badges, CTAs. Celebratory, attention-grabbing. */
    announce: [0.34, 1.56, 0.64, 1.0] as const,
    /** Instant, minimal — toggles, checkboxes. No overshoot, no lag. */
    snap: [0.12, 0.0, 0.08, 1.0] as const,
  },
  duration: {
    /** High-frequency: hover states, toggles, button press — stay out of the way. */
    fast: 150,
    /** Standard UI: dropdowns, tabs, cards. */
    normal: 250,
    /** Significant changes: panels, modals opening. */
    slow: 400,
    /** Milestone / first-run / celebration only. */
    dramatic: 600,
  },
} as const);

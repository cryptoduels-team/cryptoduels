/** Apple-inspired spring presets for Framer Motion.
 * Based on iOS 17+ spring API mapped to Framer Motion duration+bounce.
 * Single source of truth for all Framer Motion transitions in the app. */
export const spring = {
  /** Quick, responsive — UI controls, toggles */
  snappy: { type: 'spring' as const, duration: 0.35, bounce: 0.15 },
  /** No bounce, clean — modals, sheets, navigation */
  smooth: { type: 'spring' as const, duration: 0.5, bounce: 0 },
  /** Relaxed, ambient — background elements, layout shifts */
  gentle: { type: 'spring' as const, duration: 0.7, bounce: 0 },
  /** Energetic — success states, celebrations */
  bouncy: { type: 'spring' as const, duration: 0.6, bounce: 0.3 },
  /** Very bouncy — game results, rewards */
  playful: { type: 'spring' as const, duration: 0.5, bounce: 0.4 },
  /** Near-instant — button press/release */
  interactive: { type: 'spring' as const, duration: 0.15, bounce: 0 },
  /** Settling — counters, loaders */
  flattened: { type: 'spring' as const, duration: 0.5, bounce: -0.3 },
  /** Button press (stiffness-based for < 100ms response) */
  press: { type: 'spring' as const, stiffness: 400, damping: 17 },
  /** Button release (slightly softer than press) */
  release: { type: 'spring' as const, stiffness: 300, damping: 20 },
} as const;

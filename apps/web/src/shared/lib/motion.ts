/** Spring presets carry the same 300 ms ceiling as the duration tokens:
 * "Mantén la mayoría de las animaciones de UI bajo 300 ms".
 *
 * Stiffness-based presets (press) are exempt by construction: they answer
 * in well under 100 ms and are not described by a duration.
 */
export const spring = {
  /** Quick, responsive — UI controls, toggles. */
  snappy: { type: 'spring' as const, duration: 0.25, bounce: 0.15 },
  /** No bounce, clean — modals, sheets, navigation. */
  smooth: { type: 'spring' as const, duration: 0.25, bounce: 0 },
  /** Relaxed, ambient — background elements, layout shifts. */
  gentle: { type: 'spring' as const, duration: 0.3, bounce: 0 },
  /** Energetic — success states, celebrations. */
  bouncy: { type: 'spring' as const, duration: 0.3, bounce: 0.3 },
  /** Very bouncy — game results, rewards. */
  playful: { type: 'spring' as const, duration: 0.25, bounce: 0.4 },
  /** Near-instant — button press/release. */
  interactive: { type: 'spring' as const, duration: 0.15, bounce: 0 },
  /** Button press (stiffness-based for < 100ms response). */
  press: { type: 'spring' as const, stiffness: 400, damping: 17 },
} as const;

/** animateView utility — scroll-driven animations from Motion v12.
 *
 * animateView is imported from "motion" (root package), NOT "motion/react".
 * It is the ESM entry point for view-based animations tied to scroll position,
 * viewport intersection, and scrubbed timelines.
 *
 * Usage:
 *   import { animateView } from "motion";  // NOT motion/react
 *   animateView(el => {
 *     el.animate(
 *       { opacity: [0, 1], scale: [0.95, 1] },
 *       { duration: 0.5, easing: "spring(stiffness: 200, damping: 20)" }
 *     );
 *   });
 *
 * CryptoDuels application:
 * - Ideal for landing-page scrolltellings (GSAP territory per project rules)
 *   and game-list reveal animations
 * - For in-game UI, stick to Framer Motion's useAnimate/AnimatePresence
 *   (imported from "motion/react")
 *
 * Key features (Motion v12 core, Jun 2026):
 * - Auto-grouping, cropping, layer naming
 * - Stagger support via .add().enter() / .add().exit()
 * - Interruption queuing: mid-transition interrupts are queued sequentially
 * - Prefer View Transitions API for route changes (200-400ms)
 *
 * Example: batch game card reveals on scroll entry
 *   animateView().add(".game-card");
 *   animateView().add(".tier-card", {
 *     keyframes: { opacity: [0, 1], y: [12, 0] },
 *     options: { duration: 0.4, easing: "spring(stiffness: 200, damping: 20)" }
 *   });
 *
 * See: https://motion.dev/docs/animate-view */

import { animateView as animateViewCore } from 'motion';

/** Re-export with clear import convention.
 * Always import from "motion" (root), never "motion/react".
 *
 * @example
 *   // Correct — root package
 *   import { animateView } from "@shared/lib/scroll-animate";
 *
 *   // Wrong — motion/react is for React hooks (useAnimate, useScroll)
 *   import { animateView } from "motion/react"; // ERROR
 */
export const animateView = animateViewCore;

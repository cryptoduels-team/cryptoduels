/**
 * Scroll position changes are orientation, not decoration: a user who asks the OS
 * for less motion still gets where they asked to go, they just stop travelling
 * through an animation they did not ask for.
 *
 * The previous implementation hand-rolled the journey with
 * `requestAnimationFrame` + a cubic ease. That is the anti-pattern the motion
 * guidance names: the browser already animates scrolling off the main thread
 * (`behavior: 'smooth'`), and a rAF loop competes with it for frames.
 */
import { prefersReducedMotion } from '@/shared/motion/reduced-motion';

function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

export function smoothScrollToTop(): void {
  if (typeof window === 'undefined') return;
  if (window.scrollY === 0) return;
  window.scrollTo({ top: 0, behavior: scrollBehavior() });
}

export function smoothScrollToElement(id: string): void {
  if (typeof window === 'undefined') return;
  const target = document.getElementById(id);
  if (!target) return;

  const top = target.getBoundingClientRect().top + window.scrollY;
  window.scrollTo({ top, behavior: scrollBehavior() });
}
